import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../css/app.css',import.meta.url),'utf8');
const menu=html.slice(html.indexOf('id="settingsMenu"'),html.indexOf('id="settingsSectionBar"'));
test('settings plain groups, no icons or duplicates (v4.73.0)',()=>{
 assert.doesNotMatch(menu,/settings-menu-icon|Frequent/);
 for(const label of ['Insulin and meals','Glucose sensor','Look, child mode and safety','Sharing and backup','About Pipsteady','Meal times and ratios','Dexcom sensor','Family sharing choice']) assert.match(menu,new RegExp(label));
 const order=[...menu.matchAll(/data-settings-open="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(order).size,order.length);
 assert.equal(order.at(-1),'settings-danger');
 assert.match(css,/v4\.73\.0 Settings simplified/);
 assert.match(css,/@media \(min-width:900px\)[\s\S]*\.settings-menu\{max-width:980px/);
 assert.match(css,/Desktop alignment: one centred column/);
 assert.match(css,/\.view:not\(\[hidden\]\)\{display:grid/);
 assert.match(html,/dataChartReadout/);
});
