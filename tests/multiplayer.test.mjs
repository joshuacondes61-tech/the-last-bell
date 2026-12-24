import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const port = 38765;
const base = 'http://127.0.0.1:' + port;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFor = async (check, timeout = 5000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await sleep(40);
  }
  throw Error('Timed out waiting for expected server state');
};
async function client() {
  const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws');
  const inbox = [];
  ws.on('message', raw => {
    const msg = JSON.parse(raw);
    if (msg.type === 'ping') ws.send(JSON.stringify({type:'pong', ts:msg.ts}));
    inbox.push(msg);
  });
  await new Promise((resolve,reject) => { ws.once('open', resolve); ws.once('error', reject); });
  return {
    ws, send: msg => ws.send(JSON.stringify(msg)),
    take: (type, pred = () => true) => waitFor(() => {
      const i = inbox.findIndex(m => m.type === type && pred(m));
      return i < 0 ? null : inbox.splice(i, 1)[0];
    }, 7000),
  };
}

test('co-op lifecycle: ready checks, match start, session restoration, floor lift, and owned tool pickups', { timeout: 35000 }, async t => {
  const process = spawn(processExec(), ['--import', 'tsx', 'server.ts'], {
    env: { ...globalThis.process.env, PORT: String(port), NODE_ENV: 'production' }, stdio: 'ignore'
  });
  t.after(() => process.kill());
  const health = await waitFor(async () => {
    try { const r = await fetch(base + '/api/health'); return r.ok ? r.json() : false; } catch { return false; }
  }, 8000);
  assert.equal(health.status, 'ok');
  const host = await client(), guest = await client(), attacker = await client();
  t.after(() => { host.ws.terminate(); guest.ws.terminate(); attacker.ws.terminate(); });
  host.send({type:'room:create', playerId:'host', name:'Host'});
  const initial = await host.take('room:joined');
  const roomCode = initial.state.roomCode;
  guest.send({type:'room:join', roomCode, playerId:'guest', name:'Guest'});
  const joined = await guest.take('room:joined');
  assert.equal(joined.state.players.length, 2);
  assert.ok(joined.resumeToken);
  assert.equal(joined.state.players.some(p => 'resumeToken' in p), false);
  host.send({type:'room:start'});
  assert.match((await host.take('error')).message, /ready/i);
  guest.send({type:'room:ready', ready:true});
  await host.take('room:state', m => m.state.players.every(p => p.ready));
  host.send({type:'room:start'});
  const started=await host.take('room:state', m => m.state.status === 'in_progress');
  assert.equal(started.state.hunters.length,25);
  guest.send({type:'player:action',action:'collect_item',itemId:'item_exit_key'});
  const denied = await guest.take('room:state', m => m.state.status === 'in_progress');
  assert.equal(denied.state.collectedItemIds.includes('item_exit_key'), false);
  attacker.send({type:'room:join', roomCode, playerId:'guest', name:'Impostor'});
  assert.match((await attacker.take('error')).message, /restore/i);
  guest.ws.terminate();
  await host.take('room:state', m => m.state.players.some(p => p.id === 'guest' && !p.connected));
  const restored = await client();
  t.after(() => restored.ws.terminate());
  restored.send({type:'room:join', roomCode, playerId:'guest', name:'Guest', resumeToken:joined.resumeToken});
  const result = await restored.take('room:joined');
  assert.equal(result.state.status, 'in_progress');
  assert.equal(result.state.players.find(p => p.id === 'guest').connected, true);
  // A remote request cannot summon the elevator to an arbitrary floor.
  restored.send({type:'player:action',action:'elevator_call',floor:3});
  const deniedLift=await restored.take('room:state',m=>m.state.status==='in_progress');
  assert.equal(deniedLift.state.lift.floor,0);
  assert.equal(deniedLift.state.lift.phase,'idle');
  // Host boards the real ground-floor cab. Both clients observe the same ride.
  host.send({type:'player:move',x:5.8,y:0,z:-18.8,hiding:true});
  await host.take('room:tick',m=>m.players.some(p=>p.id==='host'&&p.x===5.8&&p.z===-18.8));
  host.send({type:'player:action',action:'elevator_ride',floor:3});
  await restored.take('room:tick',m=>m.lift.phase==='moving'&&m.lift.target===3);
  const arrival=await host.take('room:tick',m=>m.lift.floor===3&&m.lift.phase==='idle');
  assert.equal(arrival.lift.y,13.8);
  assert.equal(arrival.players.find(p=>p.id==='host').y,13.8);
  await restored.take('room:tick',m=>m.lift.floor===3&&m.lift.phase==='idle');
  // Tool ownership is awarded only by an accepted server-side pickup.
  restored.send({type:'player:move',x:24,y:0,z:-3.1,hiding:true});
  await restored.take('room:tick',m=>m.players.some(p=>p.id==='guest'&&p.x===24&&p.z===-3.1));
  restored.send({type:'player:action',action:'collect_item',itemId:'item_drone'});
  const pickup=await host.take('room:state',m=>m.state.collectedItemIds.includes('item_drone'));
  assert.deepEqual(pickup.state.players.find(p=>p.id==='guest').toolIds,['item_drone']);
  assert.deepEqual(pickup.state.players.find(p=>p.id==='host').toolIds,[]);

});
function processExec() { return globalThis.process.execPath; }
