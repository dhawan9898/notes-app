---
title: "Data-Center Fabrics: Leaf-Spine Clos, eBGP Underlay and ECMP"
track: networking
module: Routing
moduleOrder: 5
order: 10
level: expert
summary: "Why data centers use a leaf-spine Clos instead of a core/aggregation tree, how oversubscription and scale are computed, the eBGP-everywhere underlay (RFC 7938), and a six-namespace Linux lab showing how ECMP hash policy decides load balance, why one flow never splits, and how a dead uplink is withdrawn."
prerequisites:
  - "Forwarding: Routing Table, Longest-Prefix Match, Policy Routing and ECMP"
  - "BGP-4 Fundamentals: Sessions, Messages, Attributes and Best-Path Selection"
sources:
  - label: "RFC 7938 — Use of BGP for Routing in Large-Scale Data Centers"
    url: https://www.rfc-editor.org/rfc/rfc7938
  - label: "RFC 2992 — Analysis of an Equal-Cost Multi-Path Algorithm"
    url: https://www.rfc-editor.org/rfc/rfc2992
  - label: "RFC 8950 — Advertising IPv4 NLRI with an IPv6 Next Hop (obsoletes RFC 5549)"
    url: https://www.rfc-editor.org/rfc/rfc8950
  - label: "RFC 6793 — BGP Support for Four-Octet AS Numbers"
    url: https://www.rfc-editor.org/rfc/rfc6793
  - label: "RFC 7348 — VXLAN"
    url: https://www.rfc-editor.org/rfc/rfc7348
  - label: "Linux kernel — ip-sysctl, fib_multipath_hash_policy"
    url: https://www.kernel.org/doc/html/latest/networking/ip-sysctl.html
  - label: "C. Clos, \"A study of non-blocking switching networks\" (Bell System Technical Journal, 1953)"
    url: https://ieeexplore.ieee.org/document/6770468
---

The classic campus design is a **tree**: access switches under distribution switches under a core. Traffic between two servers may have to climb to the top, so the top links carry the sum of everything below them, and spanning tree blocks the redundant links to avoid loops. That suits "north-south" traffic (clients to a few servers). Modern data centers are dominated by **east-west** traffic (servers talking to servers: storage replication, microservices, distributed training) and want predictable bandwidth and latency between *any* two servers. The answer is a **folded Clos network**, usually called **leaf-spine**.

## The leaf-spine topology

```mermaid
graph TB
  S1[spine 1] --- L1[leaf 1]
  S1 --- L2[leaf 2]
  S1 --- L3[leaf 3]
  S2[spine 2] --- L1
  S2 --- L2
  S2 --- L3
  L1 --- H1[servers]
  L2 --- H2[servers]
  L3 --- H3[servers]
```

- Every **leaf** (top-of-rack switch) connects to **every spine**. Leaves never connect to leaves; spines never connect to spines.
- Servers attach only to leaves. Any server-to-server path across racks is **leaf → spine → leaf**: always exactly three switch hops, so latency is uniform.
- With *k* spines there are *k* equal-cost paths between any two leaves. Add bandwidth by adding spines; add ports by adding leaves. A 3-stage fabric scales until spine port count runs out; bigger fabrics add a **super-spine** layer (5-stage Clos), typically built from *pods* (a set of leaves and spines) joined by a super-spine plane.
- No spanning tree: every link is a **routed** point-to-point link and every path is used at once.

### Sizing and oversubscription

If a leaf has *d* downlink ports to servers and *u* uplink ports (one per spine), its **oversubscription ratio** is (d × downlink speed) / (u × uplink speed). 48 × 25G down and 6 × 100G up is 1200G over 600G = 2:1. A ratio of 1:1 is non-blocking (expensive); 3:1 is common for general compute. The number of leaves is bounded by the spine's port count, and the number of spines by the leaf's uplink count: with 64-port switches, 32 down + 32 up gives 32 spines × 64 leaves = 2048 server ports at 1:1 in a three-stage fabric.

Design rules that follow: all links the same speed (or ECMP weights get awkward), no failure of one spine should cut more than 1/*k* of capacity, and the fabric should be built from identical, cheap boxes rather than a few huge chassis (the original motivation in Clos's 1953 telephone-switching paper).

## The underlay: routed, with eBGP

RFC 7938 documents why large operators run **eBGP** as the underlay protocol, even though BGP is an exterior protocol:

- **Simple and well understood**: one protocol, no flooding domain. A link-state IGP floods every topology change to every node, and in a fabric with thousands of nodes that churn is global; BGP spreads reachability by prefix and keeps failures local.
- **Policy**: communities and AS-path filtering control exactly where routes go (for example, keep a rack's prefix from being re-advertised upward during maintenance).
- **ECMP for free**: with the same AS-path *length*, BGP can install several paths (multipath).
- Runs over TCP on directly connected links, with fast failure detection through BFD or link-down events.

A common layout gives **each leaf its own private ASN** (4-byte private AS numbers, RFC 6996) and **all spines of a tier a shared ASN**. Because the two leaves are in different ASes, paths leaf→spine→leaf look like AS-paths of equal length, so a remote prefix is learned from every spine with the same length and multipath works. The shared spine ASN also gives **loop prevention for free**: a route that went leaf → spine → another leaf and tried to come back up through a spine would contain the spine's ASN and be rejected, which is exactly the "valley-free" routing rule (never go up, down, then up again).

Practical details:

| Topic | Typical choice |
|---|---|
| Neighbor discovery | **BGP unnumbered**: eBGP over IPv6 link-local with IPv4 routes carried over an IPv6 next hop per RFC 8950 (formerly RFC 5549), so no /30 or /31 addresses to allocate per link |
| Multipath across different ASes | enable multipath-relax (`bestpath as-path multipath-relax`) so paths via different neighbor ASNs of the same length count as equal |
| Timers | BFD (see the BFD note) or aggressive keepalive/hold timers; many fabrics rely on link-down detection |
| Prefixes advertised | server subnets and loopbacks only; **no default** needed from leaf to spine, defaults only at the border |
| Convergence | leaf failure affects its servers only; spine failure removes 1/*k* of the capacity and every leaf drops that next hop |
| Overlay | VXLAN with BGP EVPN (see that note) runs on top, so VLAN/tenant mobility doesn't need L2 in the fabric |

The underlay only has to deliver the VTEP loopbacks; the overlay carries tenant networks. Keep the underlay as stateless and boring as possible.

## ECMP: how a packet picks a spine

When a route has several next hops, the forwarding plane hashes some packet fields and uses the result to select one. Two properties are essential (RFC 2992 analyses the common algorithms):

1. **Per-flow, not per-packet**. All packets with the same hash input follow the same path, which keeps TCP segments in order. Per-packet spraying would reorder packets and trigger spurious retransmissions.
2. **The hash input decides the balance**. Hash on only source and destination IP and every flow between two hosts uses the same path; hash on the 5-tuple (addresses, protocol, ports) and flows spread.

Consequences that surprise people:

- **A single flow never exceeds one link**: a single TCP stream between two servers is limited to one 100G uplink even if there are 8 of them. Parallel streams (multiple connections, QUIC with varied ports, RoCE with varied UDP source ports) are how applications use the fabric.
- **Elephant flows collide**: with few large flows, random hashing can put two on one link while another sits idle. The balance only evens out with *many* flows.
- **Hash polarization**: if every tier uses the same hash function and fields, the flows that picked "uplink 1" at the leaf all pick "uplink 1" again at the spine, and some links stay empty. Switches avoid this with a per-switch hash seed.
- **Failures reshuffle**: with plain modulo hashing, removing one of *k* next hops may remap many flows, not just those on the failed link; **resilient hashing** and consistent-hash schemes minimize this.
- **Alternatives**: flowlet switching, packet-spraying with reordering tolerance in the NIC, and adaptive routing (in AI/HPC fabrics) trade the per-flow guarantee for better balance.

## Lab: a four-switch fabric in namespaces

Two leaves (`l1`, `l2`), two spines (`s1`, `s2`), a host behind each leaf, all links routed. Leaf `l1` has a two-way ECMP route to the far subnet, as BGP would install it. The script then sends 200 UDP packets from distinct source ports and counts packets leaving `l1` on each uplink, under the two Linux hash policies (`fib_multipath_hash_policy` 0 = layer 3 only, 1 = layer 4 5-tuple), then repeats with one single flow, then takes an uplink down.

```bash
#!/bin/sh
# Leaf-spine Clos: hosts h1,h2 behind leaves l1,l2; spines s1,s2 (every leaf connects to every spine).
mount -t tmpfs tmpfs /run; mkdir -p /run/netns
for n in h1 h2 l1 l2 s1 s2; do ip netns add $n; ip -n $n link set lo up; ip netns exec $n sysctl -qw net.ipv4.ip_forward=1; done
link() { ip link add $1 type veth peer name $2; ip link set $1 netns $3; ip link set $2 netns $4; ip -n $3 addr add $5 dev $1; ip -n $4 addr add $6 dev $2; ip -n $3 link set $1 up; ip -n $4 link set $2 up; }
link h1e l1h h1 l1 10.1.0.2/24 10.1.0.1/24
link h2e l2h h2 l2 10.2.0.2/24 10.2.0.1/24
link l1s1 s1l1 l1 s1 10.0.11.1/30 10.0.11.2/30
link l1s2 s2l1 l1 s2 10.0.12.1/30 10.0.12.2/30
link l2s1 s1l2 l2 s1 10.0.21.1/30 10.0.21.2/30
link l2s2 s2l2 l2 s2 10.0.22.1/30 10.0.22.2/30
ip -n h1 route add default via 10.1.0.1; ip -n h2 route add default via 10.2.0.1
# each leaf has an equal-cost route to the other leaf's subnet through both spines (what BGP/OSPF ECMP would install)
ip -n l1 route add 10.2.0.0/24 nexthop via 10.0.11.2 dev l1s1 nexthop via 10.0.12.2 dev l1s2
ip -n l2 route add 10.1.0.0/24 nexthop via 10.0.21.2 dev l2s1 nexthop via 10.0.22.2 dev l2s2
ip -n s1 route add 10.2.0.0/24 via 10.0.21.1; ip -n s1 route add 10.1.0.0/24 via 10.0.11.1
ip -n s2 route add 10.2.0.0/24 via 10.0.22.1; ip -n s2 route add 10.1.0.0/24 via 10.0.12.1
echo '$ ip route show 10.2.0.0/24   (on leaf l1)'; ip -n l1 route show 10.2.0.0/24
ip netns exec h1 ping -c 1 -W 3 10.2.0.2 | grep -E "transmitted"

# send N distinct UDP flows (different source ports) from h1 to h2 and count packets leaving l1 on each uplink
flows() { ip netns exec h1 python3 -c "
import socket,sys
n=int(sys.argv[1]); mode=sys.argv[2]
for i in range(n):
    s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
    if mode=='many': s.bind(('',20000+i))      # one packet from each of n different source ports
    else: s.bind(('',20000))                   # n packets all from ONE flow (same 5-tuple)
    s.sendto(b'x',('10.2.0.2',9)); s.close()
" $1 $2; }
count() { for i in l1s1 l1s2; do ip -n l1 -s -j link show $i | python3 -c "import json,sys; print(json.load(sys.stdin)[0]['stats64']['tx']['packets'], end=' ')"; done; echo; }
delta() { a=$(count); eval "$1"; b=$(count); python3 -c "
a='$a'.split(); b='$b'.split(); d=[int(y)-int(x) for x,y in zip(a,b)]
print('packets via spine1 / spine2: %d / %d' % tuple(d))"; }

for pol in 0 1; do
  ip netns exec l1 sysctl -qw net.ipv4.fib_multipath_hash_policy=$pol
  case $pol in 0) name="L3 (src/dst IP only)";; 1) name="L4 (5-tuple)";; esac
  echo; echo "== fib_multipath_hash_policy=$pol: hash on $name =="
  echo -n "200 flows, different source ports:  "; delta "flows 200 many"
  echo -n "200 packets, one single flow:       "; delta "flows 200 one"
done

echo; echo "== link failure: l1's link to spine1 goes down =="
ip -n l1 link set l1s1 down
echo '$ ip route show 10.2.0.0/24   (on l1)'; ip -n l1 route show 10.2.0.0/24
ip netns exec l1 sysctl -qw net.ipv4.fib_multipath_hash_policy=1
echo -n "200 flows, different source ports:  "; delta "flows 200 many"
```

```text
$ unshare -Urnm sh lab.sh 2>&1
$ ip route show 10.2.0.0/24   (on leaf l1)
10.2.0.0/24 
	nexthop via 10.0.11.2 dev l1s1 weight 1 
	nexthop via 10.0.12.2 dev l1s2 weight 1 
1 packets transmitted, 1 received, 0% packet loss, time 0ms

== fib_multipath_hash_policy=0: hash on L3 (src/dst IP only) ==
200 flows, different source ports:  packets via spine1 / spine2: 1 / 201
200 packets, one single flow:       packets via spine1 / spine2: 0 / 201

== fib_multipath_hash_policy=1: hash on L4 (5-tuple) ==
200 flows, different source ports:  packets via spine1 / spine2: 99 / 102
200 packets, one single flow:       packets via spine1 / spine2: 0 / 200

== link failure: l1's link to spine1 goes down ==
$ ip route show 10.2.0.0/24   (on l1)
10.2.0.0/24 
	nexthop via 10.0.11.2 dev l1s1 weight 1 dead linkdown 
	nexthop via 10.0.12.2 dev l1s2 weight 1 
200 flows, different source ports:  packets via spine1 / spine2: 0 / 200
```

What the output shows:

- **Policy 0 (L3)**: all 200 flows, and the single flow, use one spine. The hash sees only `10.1.0.2 → 10.2.0.2`, which is identical for every packet, so the "load balancing" is a no-op. This is the Linux default for forwarded IPv4 traffic, which is why a routed Linux box doing ECMP between two hosts uses just one path until you change the policy. (The one extra packet in the 201 count is the ARP/neighbor traffic that crossed the link first.)
- **Policy 1 (L4)**: the 200 flows split about evenly (roughly 100/100; exact split varies with the ports used), but the **single flow still goes entirely to one spine**, as the per-flow rule demands.
- **Link down**: the route is marked `dead linkdown` for the failed next hop; all traffic now uses the remaining spine. No routing protocol ran here; with a real protocol the dead next hop would be withdrawn through BGP/BFD, but the *kernel* reaction to the carrier loss is immediate if you set `net.ipv4.conf.<if>.ignore_routes_with_linkdown=1`, and in this case Linux already skipped the dead next hop of a multipath route.

## Operating a fabric

- **Verify symmetry**: every leaf should see *k* next hops for every remote prefix. A missing next hop quietly halves capacity without breaking connectivity, so alert on next-hop count, not only reachability.
- **Drain before maintenance**: set a community or AS-path prepend (or shut the BGP session gracefully with **graceful shutdown**, RFC 8326) so traffic moves off a device before it is touched.
- **Watch link utilization spread** across uplinks: a persistent imbalance means polarization, a hash that is missing the L4 ports, or a few elephant flows.
- **MTU**: VXLAN adds about 50 bytes; set the underlay to jumbo (e.g. 9216) so the overlay can carry 1500-byte or 9000-byte tenant packets without fragmentation.
- **Failure domains**: size pods so that losing one leaf or one spine is a routine event, and keep control-plane state (route counts per leaf) well below table limits.

## Key takeaways

- Leaf-spine gives uniform three-hop latency and scales by adding spines (bandwidth) or leaves (ports); oversubscription is the ratio of downlink to uplink capacity at the leaf.
- The underlay is routed point-to-point links with eBGP (RFC 7938): per-leaf ASNs, shared spine ASN, multipath, BGP unnumbered; the overlay (VXLAN/EVPN) carries tenant networks.
- ECMP is per flow. Which fields are hashed decides whether load spreads; one flow can never use more than one path.
- On Linux, `fib_multipath_hash_policy=1` (or 2/3 for inner headers) is needed for real balancing of forwarded IPv4 traffic; the default L3 policy sends one host pair down a single path.
- Monitor next-hop counts and per-uplink spread; avoid hash polarization and drain devices gracefully before maintenance.
