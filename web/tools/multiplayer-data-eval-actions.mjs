// A missing/failed AI answer is never an implicit pass. Pass is a real action
// and must be requested explicitly by the runtime, including on forced turns.
export function requireExplicitMove(moves,engine) {
  if(!Array.isArray(moves)||moves.length===0||!moves[0]||typeof moves[0]!=='object')throw new Error('Runtime returned no explicit action');
  const move=moves[0];
  if(move.point===null){if(move.type!=='pass')throw new Error('Runtime null action is not an explicit PASS');return move;}
  if(!Array.isArray(move.point)||move.point.length!==2||!move.point.every(Number.isInteger)||!engine._keyToIdx.has(move.point.join(',')))throw new Error('Malformed runtime placement');
  if(move.type==='pass')throw new Error('PASS cannot contain a placement');
  return move;
}
