export const VERSION = 'academy-product-research-v3-20261230.1';
export const initial = () => ({ stage: 'goal', goal: null, attempts: 0, corrected: false });
export function advance(state, action) {
  if (action === 'restart') return initial();
  if (state.stage === 'goal' && ['budget', 'safety', 'market'].includes(action))
    return { ...state, goal: action, stage: 'practice' };
  if (state.stage === 'practice' && ['signals', 'study', 'charts'].includes(action))
    return { ...state, attempts: state.attempts + 1, stage: action === 'study' ? 'transfer' : 'feedback' };
  if (state.stage === 'feedback' && action === 'retry')
    return { ...state, stage: 'practice', corrected: true };
  if (state.stage === 'transfer' && ['needed', 'spare'].includes(action))
    return { ...state, stage: action === 'needed' ? 'summary' : 'transfer-feedback' };
  if (state.stage === 'transfer-feedback' && action === 'retry') return { ...state, stage: 'transfer' };
  if (state.stage === 'summary' && action === 'demo') return { ...state, stage: 'demo' };
  if (state.stage === 'demo' && action === 'explain') return { ...state, stage: 'mentor' };
  if (state.stage === 'mentor' && action === 'next') return { ...state, stage: 'next' };
  return state;
}
