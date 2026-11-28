import assert from 'node:assert/strict';
import '../TopologyGameEngine.js';
import { GameEngine } from '../GameEngine.js';
import { createSurfacePreset } from '../BoardPresets.js';
import { buildTopologyTerritoryDisplay, pointInDisplayPolygon } from '../TerritoryDisplay.js';
import { buildSurfaceCells, resolveSurfaceSamplePlayer } from '../TopologySurface3D.js';

const has = (pieces, player, point, faceId) => pieces.some(p => p.player === player && (!faceId || p.faceId === faceId) && pointInDisplayPolygon(point,p.polygon));
// Three legal actions on the real sphere, with complete original components.
// The two physically played edges of u:0,1 meet at cv:2; its third edge is
// unplayed. This is the native open-V contour, not an inferred closed wall.
const game=new GameEngine({boardDefinition:createSurfacePreset('sphere',{gridSize:7})});
for(const id of ['cv:2','cv:14','cv:5']) assert.equal(game.playMove(id).success,true,id);
const score=structuredClone(game.getScoreboard()), snap=game.getSnapshot(), original=structuredClone(snap.territories);
const face=snap.topology.viewBoard.faces.find(f=>f.id==='u:0,1');
const copies=new Map(snap.topology.viewBoard.pointCopies.map(c=>[c.id,c]));
assert.deepEqual(face.copyIds.map(id=>snap.boardStates[copies.get(id).canonicalVertexId]),[2,1,1]);
assert.ok(snap.territories.BLACK.components.some(c=>c.counted));
const shapes=buildTopologyTerritoryDisplay(snap);
assert.ok(has(shapes,'BLACK',[1/3,4/3],face.id),'true local open V remains colored');
assert.ok(!has(shapes,'BLACK',[1/3,1/3],'u:0,0'),'unrelated face remains uncolored');
assert.deepEqual(snap.territories,original);assert.deepEqual(game.getScoreboard(),score);
const cells=buildSurfaceCells(snap,3);
const vCells=cells.cells.filter(c=>c.faceId===face.id);
assert.ok(vCells.length && vCells.every(cell=>cell.player==='BLACK'),'3D samples of the entire V face are black');
for(const cell of vCells) {
  const expected=resolveSurfaceSamplePlayer(shapes.filter(p=>p.faceId===face.id && pointInDisplayPolygon(cell.atlasCenter,p.polygon)));
  assert.equal(cell.player,expected);
}

// Isolated geometry fixture: a small native open contour and two distant
// genuine face-boundary loops. One contains an enemy and must stay empty;
// the other remains visible even though the open contour already rendered.
const def=createSurfacePreset('cylinder',{width:12,height:12});def.seamPairs=[];
const fixture=new GameEngine({boardDefinition:def}).getSnapshot(),view=fixture.topology.viewBoard;
for(const id of Object.keys(fixture.boardStates))fixture.boardStates[id]=0;
fixture.territories={BLACK:{area:0,renderPoints:[],components:[]}};
const at=(x,y)=>view.pointCopies.find(c=>c.coordinate[0]===x&&c.coordinate[1]===y);
const byId=new Map(view.pointCopies.map(c=>[c.id,c]));
for(const c of [[1,1],[2,1],[1,2]].map(([x,y])=>at(x,y)))fixture.boardStates[c.canonicalVertexId]=1;
const safe=at(8,8),enemy=at(5,8);
const selected=new Set(view.faces.filter(f=>f.copyIds.includes(safe.id)||f.copyIds.includes(enemy.id)).map(f=>f.id));
const groups=new Map();
for(const f of view.faces)for(let i=0;i<3;i++){
  const a=f.copyIds[i],b=f.copyIds[(i+1)%3],key=[a,b].sort().join('|'),edge={id:`${f.id}:${i}`,face:f,a,b};
  const group=groups.get(key)??[];group.push(edge);groups.set(key,group);
}
const walls=[];
for(const group of groups.values())for(const edge of group)if(selected.has(edge.face.id)&&group.filter(x=>x!==edge).every(x=>!selected.has(x.face.id))){
  walls.push(edge.id);for(const id of [edge.a,edge.b])fixture.boardStates[byId.get(id).canonicalVertexId]=2;
}
fixture.boardStates[enemy.canonicalVertexId]=3;fixture.topologyPaths={BLACK:[{edgeOccurrences:walls}]};
const fixtureScore=structuredClone(fixture.territories),parts=buildTopologyTerritoryDisplay(fixture);
assert.ok(has(parts,'BLACK',[1.2,1.2]),'open contour remains visible');
assert.ok(has(parts,'BLACK',[8.1,8.1]),'independent enemy-free closed pocket remains visible');
assert.ok(!has(parts,'BLACK',[5.1,8.1]),'enemy pocket remains uncolored');
assert.deepEqual(fixture.territories,fixtureScore);
assert.ok(parts.every(p=>p.polygon.reduce((s,q,i)=>s+q[0]*p.polygon[(i+1)%p.polygon.length][1]-q[1]*p.polygon[(i+1)%p.polygon.length][0],0)>0),'same-player overlaps have consistent winding');
console.log('PASS: legal sphere open V and independent safe/enemy pockets');
