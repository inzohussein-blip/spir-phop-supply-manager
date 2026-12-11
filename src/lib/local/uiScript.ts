/** The look's storage key and its pre-paint script (plain module: used by the root layout on the server). */
export const UI_KEY = "supply-ui";
/** The new look's accent colour (green, the default, is stored as nothing). */
export const ACCENT_KEY = "supply-ui-accent";
/** Sets `data-ui="new"` (and its `data-accent`) on <html> before the first paint when the new look was chosen (the classic is the default). */
export const uiScript = `try{var d=document.documentElement;if(localStorage.getItem('${UI_KEY}')==='new')d.setAttribute('data-ui','new');var a=localStorage.getItem('${ACCENT_KEY}');if(a&&/^[a-z]+$/.test(a))d.setAttribute('data-accent',a)}catch(e){}`;
