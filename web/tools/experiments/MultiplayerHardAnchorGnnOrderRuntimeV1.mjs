// New algorithm relative to Hard: learned root visitation only. This is not a
// single-factor causal analysis of the failed heuristic-candidate-v2 algorithm.
import { createMediumRuntime } from '../../web前端/MultiplayerRuntime.js';
import { checkIsolatedUltimateResearch } from '../../web前端/MultiplayerUltimateAdmission.js?v=20261023-admission1';
import { inferMultiplayerLogitsWithoutLegalMask } from './MultiplayerLazyGnnArgmaxV1.mjs';
import { createHardAnchorOrderSearchV1 } from './MultiplayerHardAnchorOrderSearchV1.generated.mjs';

export const HARD_ANCHOR_ORDER_ID='multiplayer-ultimate-hard-anchor-gnn-order-v1-experiment';
export const HARD_ANCHOR_ORDER_ALGORITHM='hard-anchor-gnn-order-v1';
const MODEL_ID='multiplayer-ultimate-heuristic-unqualified-v2-candidate';
const FLAGS=Object.freeze({teacherQualified:false,strengthVerified:false,productionPromoted:false,candidateOnly:true});
const HEX=/^[a-f0-9]{64}$/;
const assert=(value,message)=>{if(!value)throw new Error(message);};
const context=e=>JSON.stringify({rulesVersion:e.rulesVersion,gridSize:e.gridSize,playerCount:e.playerCount,
  boardShape:e.boardShape,activePlayers:e.activePlayers,startPlayer:e.startPlayer,initialPositions:e.initialPositions});
const valid=e=>e?.rulesVersion==='territory-v2'&&[3,4,5,6].includes(e.playerCount)&&Number.isInteger(e.gridSize)
  &&e.gridSize>=5&&e.gridSize<=15&&e.boardShape===(e.playerCount===3?'triangle':'hexagon');
export async function loadHardAnchorGnnOrderRuntime(engine,{model,experimentIdentity,candidateIdentity}={}){
  assert(valid(engine),'Unsupported order-only candidate context');
  assert(HEX.test(experimentIdentity??''),'Missing frozen experiment identity');
  const admission=checkIsolatedUltimateResearch({entry:'isolated-experiment',isolated:true,candidateOnly:true,
    productionPromoted:false,experimentIdentity,modelId:HARD_ANCHOR_ORDER_ID});
  assert(admission.allowed&&admission.persistAsProductChoice===false,'Isolated candidate admission denied');
  assert(model?.spec&&typeof model.evaluate==='function','Missing candidate model');
  const keys=['sourceModelId','assetSha256','trainingIdentity','selectedStep','numericalVerificationSha256','outputManifestSha256','numericalStatus',...Object.keys(FLAGS)].sort();
  assert(candidateIdentity&&JSON.stringify(Object.keys(candidateIdentity).sort())===JSON.stringify(keys),'Invalid candidate identity fields');
  for(const name of['assetSha256','trainingIdentity','numericalVerificationSha256','outputManifestSha256'])assert(HEX.test(candidateIdentity[name]??''),`Invalid candidate identity ${name}`);
  for(const[name,value]of Object.entries(FLAGS))assert(candidateIdentity[name]===value&&model.spec[name]===value,`Invalid candidate flag ${name}`);
  assert(candidateIdentity.sourceModelId===MODEL_ID&&model.spec.id===MODEL_ID,'Candidate source model mismatch');
  assert(candidateIdentity.numericalStatus==='PASS_UNQUALIFIED_HEURISTIC_V2_NUMERICS'
    &&model.spec.status==='TRAINED_UNQUALIFIED_HEURISTIC_CANDIDATE','Numerically verified candidate required');
  assert(model.spec.asset_sha256===candidateIdentity.assetSha256&&model.spec.training?.identity===candidateIdentity.trainingIdentity
    &&Number.isInteger(candidateIdentity.selectedStep)&&candidateIdentity.selectedStep>0&&model.spec.training?.updates===candidateIdentity.selectedStep,
    'Candidate training or asset identity mismatch');
  const bound=context(engine),evaluate=model.evaluate,specIdentity=JSON.stringify(model.spec),identity=structuredClone(candidateIdentity);
  const medium=await createMediumRuntime(engine);
  let ordering=null;
  const base=createHardAnchorOrderSearchV1(engine,medium,{rootOrderResolver({engine:owned,roots,check}){
    assert(model.evaluate===evaluate&&JSON.stringify(model.spec)===specIdentity,'Candidate model identity changed');
    check();ordering.attempted=true;const started=performance.now();
    try{
      // Complete native roots already exist. GNN logits only rank those roots;
      // legal argmax, normalization and learned PASS/value heads are unnecessary.
      const inferred=inferMultiplayerLogitsWithoutLegalMask(model,owned),scores=new Map();
      for(const root of roots)if(root.point!==null){const name=root.point.join(','),index=owned._keyToIdx.get(name);
        assert(Number.isInteger(index)&&Number.isFinite(inferred.pointScores[index]),'Invalid GNN ordering logit');scores.set(name,inferred.pointScores[index]);}
      check();ordering.completed=true;ordering.legalRoots=scores.size;return scores;
    }finally{ordering.inferenceMs=performance.now()-started;}
  }});
  const ai={lastSearch:null,getTopMoves(source,player=source.currentPlayer,topN=5){
    const started=performance.now();base.ai.absoluteDeadline=started+650;
    assert(valid(source)&&context(source)===bound&&source.currentPlayer===player,'Candidate runtime board or actor changed');
    assert(model.evaluate===evaluate&&JSON.stringify(model.spec)===specIdentity,'Candidate model identity changed');
    ordering={attempted:false,completed:false,inferenceMs:0,legalRoots:null};
    try{return base.ai.getTopMoves(source,player,topN);}
    finally{this.lastSearch={...base.ai.lastSearch,elapsedMs:performance.now()-started,algorithm:HARD_ANCHOR_ORDER_ALGORITHM,commonBudgetMs:650,
      ordering:{...ordering,timedOut:ordering.attempted&&!ordering.completed&&Boolean(base.ai.lastSearch?.timedOut)},
      baselineAlgorithm:'multiplayer-hard-heuristic-deadline-v2',gnnRole:'root-visitation-only',learnedFallback:false,
      learnedFinalTie:false,...FLAGS};}
  }};
  return{ai,modelInfo:{...base.modelInfo,id:HARD_ANCHOR_ORDER_ID,implementationId:HARD_ANCHOR_ORDER_ALGORITHM,
    algorithmVersion:HARD_ANCHOR_ORDER_ALGORITHM,experimentIdentity,candidateIdentity:identity,sourceModelSpec:structuredClone(model.spec),
    admission,evidenceTier:'unqualified-candidate-experiment',gnnRole:'root-visitation-only',
    responseModelId:medium.modelInfo.id,baselineAlgorithm:'multiplayer-hard-heuristic-deadline-v2',...FLAGS}};
}
