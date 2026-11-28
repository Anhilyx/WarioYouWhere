import { test, expect } from '@playwright/test';
async function ready(page, url = '/') {
  await page.goto(url);
  await expect(page.locator('.map-canvas')).toBeVisible();
  await expect(page.locator('.loading-overlay')).toHaveCount(0);
  if (url === '/') await expect(page.getByRole('button',{name:'Find the best meeting place'})).toBeEnabled();
}
async function mapPoint(page, lng, lat) {
  const canvas=page.locator('.map-canvas'), box=await canvas.boundingBox();
  const view=await canvas.evaluate(el=>({lat:Number(el.dataset.centerLat),lng:Number(el.dataset.centerLng),zoom:Number(el.dataset.zoom)}));
  const project=(lon,latitude)=>{const scale=256*2**view.zoom;const s=Math.sin(latitude*Math.PI/180);return [scale*(lon+180)/360,scale*(.5-Math.log((1+s)/(1-s))/(4*Math.PI))];};
  const [x,y]=project(lng,lat),[cx,cy]=project(view.lng,view.lat);
  return {x:box.x+box.width/2+x-cx,y:box.y+box.height/2+y-cy};
}
async function clickMap(page,lng,lat) { const p=await mapPoint(page,lng,lat);await page.mouse.click(p.x,p.y); }
async function manual(page,lng,lat) { await page.getByRole('button',{name:'On the map',exact:true}).click();await clickMap(page,lng,lat);await expect(page.getByText('Manual',{exact:true})).toBeVisible(); }
async function checkButtonTooltips(page) {
  const buttons=page.locator('button:visible');
  for(let i=0;i<await buttons.count();i++) {
    const button=buttons.nth(i);
    const expected=await button.getAttribute('data-tooltip');
    expect(expected).toBeTruthy();
    await button.hover();
    await expect(page.locator('#control-tooltip')).toBeVisible();
    await expect(page.locator('#control-tooltip')).toHaveText(expected);
  }
}
test('two browsers: persistent identity, positions, availability, shared place, meeting, and reconnection',async({browser,page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await ready(page);await page.getByLabel('Your nickname',{exact:true}).fill('Alice E2E');await page.getByRole('button',{name:'Save nickname'}).click();
  const firstIdentity=await (await page.request.get('/api/me')).json();
  const context2=await browser.newContext({viewport:{width:1440,height:1000}});const bob=await context2.newPage();bob.on('pageerror',error=>errors.push(error.message));await ready(bob);
  await bob.getByLabel('Your nickname',{exact:true}).fill('Bob E2E');await bob.getByRole('button',{name:'Save nickname'}).click();
  await expect(page.locator('.participant')).toHaveCount(2);await expect(bob.locator('.participant')).toHaveCount(2);
  const graph=await (await page.request.get('/api/graph')).json();
  const parking=graph.nodes.find(n=>n.kind==='parking');
  await manual(page,6.8034,47.49505);await manual(bob,parking.lng,parking.lat);
  await expect(page.getByText('Identity saved in this browser')).toHaveCount(0);
  await bob.locator('#availability').selectOption('later');const date=new Date(Date.now()+600000);await bob.getByLabel('Available from').fill(new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16));await bob.getByLabel('Available from').blur();
  const admin=await page.context().newPage();await ready(admin,'/admin');await admin.getByRole('button',{name:'Add a place',exact:true}).click();await clickMap(admin,6.804158,47.495211);await expect(admin.getByRole('dialog')).toBeVisible();
  await admin.getByLabel('Name',{exact:true}).fill('Shared E2E place');await admin.getByLabel('Category').selectOption('meeting');await admin.getByLabel('Allow meetings').check();await admin.getByRole('button',{name:'Save and share'}).click();await expect(admin.locator('.record').filter({hasText:'Shared E2E place'})).toHaveCount(1);await admin.getByRole('button',{name:'Close manager'}).click();
  await admin.close();
  await expect.poll(async()=>{const data=await(await bob.request.get('/api/points')).json();return data.some(p=>p.name==='Shared E2E place');}).toBe(true);
  await page.getByRole('button',{name:'Find the best meeting place'}).click();await expect(page.locator('.result-card')).toBeVisible();await expect(page.getByRole('button',{name:'Confirm this meeting'})).toBeVisible();
  await expect(page.locator('.route-access').first()).toBeVisible();
  await expect(page.getByText('All reachable places are compared. Departure follows availability, then outdoor and indoor travel.')).toHaveCount(0);
  await page.screenshot({path:'.cache/testing/screenshots/desktop.png'});
  await page.getByRole('button',{name:'Confirm this meeting'}).click();await expect(bob.getByText('CURRENT MEETING',{exact:true})).toBeVisible();await expect(bob.locator('.participant-route')).toHaveCount(2);
  await page.getByRole('button',{name:'I have arrived',exact:true}).click();await expect(bob.getByText('Arrival confirmed',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.locator('.map-canvas')).toBeVisible();
  await expect(page.getByRole('button',{name:'Find the best meeting place'})).toBeEnabled();
  expect((await(await page.request.get('/api/me')).json()).id).toBe(firstIdentity.id);
  await expect(page.getByLabel('Your nickname',{exact:true})).toHaveValue('Alice E2E');
  const tab=await page.context().newPage();await ready(tab);await expect(bob.locator('.participant')).toHaveCount(2);await tab.close();
  const state=await page.context().storageState();const reopened=await browser.newContext({storageState:state});const reopenedPage=await reopened.newPage();await ready(reopenedPage);expect((await(await reopenedPage.request.get('/api/me')).json()).id).toBe(firstIdentity.id);await reopened.close();
  await context2.close();await expect(page.locator('.participant')).toHaveCount(1);expect(errors).toEqual([]);
});
test('create a building marker, floor, room, and indoor directions',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await ready(page,'/admin');

  const graph=await (await page.request.get('/api/graph')).json();
  const testNode=graph.nodes.filter(node=>node.modes.includes('walk')).sort((a,b)=>
    Math.hypot(a.lng-6.8033,a.lat-47.4954)-Math.hypot(b.lng-6.8033,b.lat-47.4954),
  )[0];

  await page.getByRole('button',{name:'Add building',exact:true}).click();
  await clickMap(page,testNode.lng,testNode.lat);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('Name',{exact:true}).fill('E2E building');
  await page.getByRole('button',{name:'Save and share'}).click();
  const building=(await(await page.request.get('/api/buildings')).json()).find(item=>item.name==='E2E building');
  expect(building.geometry).toBeUndefined();

  await page.getByRole('button',{name:'Close manager'}).click();
  await clickMap(page,building.lng,building.lat);
  await page.getByRole('button',{name:'Edit building',exact:true}).click();
  await expect(page.getByRole('button',{name:'Buildings',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Floors',exact:true}).click();
  await page.getByRole('button',{name:'+ New'}).click();
  await page.getByLabel('Level').fill('0');
  await page.getByLabel('Name (optional)').fill('E2E ground floor');
  await page.getByRole('button',{name:'Save and share'}).click();

  const floor=(await(await page.request.get('/api/floors')).json()).find(item=>item.building_id===building.id);
  await page.getByRole('button',{name:'Rooms',exact:true}).click();
  await page.getByRole('button',{name:'+ New'}).click();
  await page.getByLabel('Floor',{exact:true}).selectOption(floor.id);
  await page.getByLabel('Name / number').fill('E2E room');
  await page.getByLabel('Allow meetings').check();
  await page.getByLabel('Indoor duration (seconds)').fill('90');
  await page.getByLabel('Indoor directions').fill('Cross the lobby and take the first door on the right.');
  await page.getByRole('button',{name:'Save and share'}).click();

  const room=(await(await page.request.get('/api/rooms')).json()).find(item=>item.name==='E2E room');
  const point=(await(await page.request.get('/api/points')).json()).find(item=>item.room_id===room.id);
  const response=await page.request.post('/api/routes/calculate',{data:{point_id:point.id,start:{lat:testNode.lat,lng:testNode.lng}}});
  expect(response.status()).toBe(200);
  const route=await response.json();
  expect(route.indoor.duration_seconds).toBe(90);
  expect(route.indoor.instructions).toContain('first door');
  expect(route.building.id).toBe(building.id);

  await page.getByRole('button',{name:'Close manager'}).click();
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'.cache/testing/screenshots/mobile.png'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('draw a campus path with automatic junctions, then edit its geometry on the map',async({page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await ready(page,'/admin');
  const ending=page.getByRole('button',{name:'End the meeting for everyone'});
  if(await ending.isVisible())await ending.click();
  const before=await (await page.request.get('/api/graph')).json();
  const segments=before.edges.filter(e=>e.costs.walk).flatMap(e=>e.geometry.coordinates.slice(1).map((b,i)=>{
    const a=e.geometry.coordinates[i];
    return {a,b,lng:(a[0]+b[0])/2,lat:(a[1]+b[1])/2,length:Math.hypot(a[0]-b[0],a[1]-b[1])};
  })).filter(p=>p.length>.0004).sort((a,b)=>Math.hypot(a.lng-6.8033,a.lat-47.4954)-Math.hypot(b.lng-6.8033,b.lat-47.4954));
  const start=segments[0];
  await page.getByRole('button',{name:'Add route',exact:true}).click();
  for(const [lng,lat] of [[start.a[0]*.75+start.b[0]*.25,start.a[1]*.75+start.b[1]*.25],[start.lng+.0004,start.lat-.0003],[start.a[0]*.25+start.b[0]*.75,start.a[1]*.25+start.b[1]*.75]])await clickMap(page,lng,lat);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Source node',{exact:true})).toHaveCount(0);
  const creating=page.waitForResponse(r=>r.url().endsWith('/api/graph/connections')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Save and share'}).click();
  const response=await creating;expect(response.status()).toBe(201);
  const created=await response.json();
  await page.getByRole('button',{name:'Close manager'}).click();
  await page.getByRole('button',{name:'Edit paths',exact:true}).click();
  const middle=created.geometry.coordinates[1];
  const next=created.geometry.coordinates[2];
  await clickMap(page,(middle[0]+next[0])/2,(middle[1]+next[1])/2);
  await expect(page.locator('.marker-icon:not(.marker-icon-middle)').first()).toBeVisible();
  const point=await mapPoint(page,middle[0],middle[1]);
  await page.keyboard.down('Alt');
  await page.mouse.move(point.x,point.y);await page.mouse.down();await page.mouse.move(point.x+40,point.y+20,{steps:8});await page.mouse.up();
  await page.keyboard.up('Alt');
  expect(errors).toEqual([]);
  await expect(page.getByRole('dialog')).toBeVisible();
  const updating=page.waitForResponse(r=>r.url().endsWith('/api/graph/edges/'+created.id)&&r.request().method()==='PATCH');
  await page.getByRole('button',{name:'Save and share'}).click();
  const updated=await updating;expect(updated.status()).toBe(200);
  const edge=await updated.json();expect(edge.geometry.coordinates).not.toEqual(created.geometry.coordinates);
  const after=await (await page.request.get('/api/graph')).json();
  expect(after.version).toBe(before.version+2);
  expect(after.cache_builds).toBe(before.cache_builds+2);
  await page.screenshot({path:'.cache/testing/screenshots/path-editing.png'});
});

test('navigation has tooltips and no editing tools; admin edits and deletes only the selected building', async ({page}) => {
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await ready(page);
  await checkButtonTooltips(page);
  await expect(page.getByRole('button',{name:'Add a place',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Edit paths',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Center on my position'}).hover();
  await expect(page.getByRole('tooltip',{name:'Center on my position',exact:true})).toBeVisible();
  await page.locator('.leaflet-control-zoom-in').hover();
  await expect(page.getByRole('tooltip',{name:'Zoom in',exact:true})).toBeVisible();
  await page.goto('/admin');
  await expect(page.locator('.loading-overlay')).toHaveCount(0);
  await expect(page.locator('.sidebar')).toHaveCount(0);
  await checkButtonTooltips(page);
  const marker=(lat,lng)=>({campus_id:'umlp-montbeliard',name:'Selected building',description:'',lat,lng});
  const firstResponse=await page.request.post('/api/buildings',{data:marker(47.4966,6.798)});
  expect(firstResponse.status()).toBe(201);
  const first=await firstResponse.json();
  const secondResponse=await page.request.post('/api/buildings',{data:{...marker(47.4912,6.8048),name:'Untouched building'}});
  expect(secondResponse.status()).toBe(201);
  const second=await secondResponse.json();

  await clickMap(page,first.lng,first.lat);
  await expect(page.getByRole('button',{name:'Edit building',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Delete building',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Edit building',exact:true}).click();
  await expect(page.getByRole('button',{name:'Buildings',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Floors',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Rooms',exact:true})).toBeVisible();
  await page.getByLabel('Description',{exact:true}).fill('Edited through the building manager');
  await page.getByRole('button',{name:'Save and share'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button',{name:'Close manager'}).click();
  const buildings=await (await page.request.get('/api/buildings')).json();
  expect(buildings.find(building=>building.id===first.id).description).toBe('Edited through the building manager');
  expect(buildings.find(building=>building.id===first.id).geometry).toBeUndefined();
  expect(buildings.find(building=>building.id===second.id).name).toBe('Untouched building');

  await clickMap(page,first.lng,first.lat);
  await expect(page.getByRole('button',{name:'Delete building',exact:true})).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Delete building',exact:true}).click();
  await expect.poll(async()=>{
    const current=await(await page.request.get('/api/buildings')).json();
    return current.some(building=>building.id===first.id);
  }).toBe(false);
  expect((await (await page.request.get('/api/buildings')).json()).some(building=>building.id===second.id)).toBe(true);
  expect(errors).toEqual([]);
});
