// The search page. Everywhere else the same panel opens as a sheet (shell.ts); this page is for links, bookmarks and the app shortcut.
import { mountSearch } from './lib/search-ui';
import { $ } from './lib/ui';

mountSearch($('[data-search]')!, { inUrl: true });
const input = $<HTMLInputElement>('[data-search-input]')!;
if (!input.value) input.focus();
