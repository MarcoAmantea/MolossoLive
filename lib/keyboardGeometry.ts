export function remainingInset(bottom:number,screen:number,keyboardTop:number|null,animation:number,safe:number){
  'worklet';
  if(!bottom)return safe;
  // Edge-to-edge Android can report the full screen as screenY even with the IME open.
  // Both sources describe the same obstruction, so never add them together.
  const reported=keyboardTop!==null&&keyboardTop>0?keyboardTop:screen;
  const edge=animation>0?Math.min(reported,screen-animation):reported;
  return Math.max(safe,Math.ceil(bottom-edge));
}
