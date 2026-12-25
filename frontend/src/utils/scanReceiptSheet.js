// A4 copies are stacked in portrait, side by side after a quarter turn.
// Read both before opening anything. A single cropped QR may straddle the split.
export function scanReceiptSheet(ctx,scan) {
  const {width,height} = ctx.canvas;
  const read = (x,y,w,h)=>{
    const {data} = ctx.getImageData(x,y,w,h);
    return scan(data,w,h,{inversionAttempts:'dontInvert'})?.data;
  };
  if (width<2 || height<2) return {};
  const horizontal = width>height;
  const mid = Math.floor((horizontal ? width : height)/2);
  const first = horizontal ? read(0,0,mid,height) : read(0,0,width,mid);
  const second = horizontal ? read(mid,0,width-mid,height) : read(0,mid,width,height-mid);
  if (first && second && first!==second) return {ambiguous:true};
  return {code:first || second || read(0,0,width,height)};
}
