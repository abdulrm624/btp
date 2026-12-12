export const PYRAMID_ROWS = 3;
export const TARGETS = [[2,0,0],[1,1,0],[1,0,1],[0,2,0],[0,1,1],[0,0,2]] as const;
export const ROTATION_DEGREES = 120;
/** Barycentric A(top), B(bottom-left), C(bottom-right). Clockwise A→C→B→A. */
export function rotatedSlot(id: number, turns = 0): number {
  if (!Number.isInteger(id) || id < 1 || id > 6) throw new Error('Unknown pyramid target');
  let [a,b,c]: number[] = [...TARGETS[id-1]];
  for (let t = 0; t < ((turns % 3)+3)%3; t++) [a,b,c] = [b,c,a];
  return TARGETS.findIndex(v => v[0] === a && v[1] === b && v[2] === c) + 1;
}
export function pyramidLayout(size: number, turns = 0) {
  if (size < 260) throw new Error('Pyramid needs at least 260 logical units.');
  const radius = size * .33, targetRadius = size * .12;
  const vertices = [[0,-radius],[-Math.sqrt(3)/2*radius,radius/2],[Math.sqrt(3)/2*radius,radius/2]];
  return TARGETS.map((_, i) => {
    const weights = TARGETS[rotatedSlot(i+1, turns)-1];
    const x = size/2 + vertices.reduce((n,v,j) => n+v[0]*weights[j]/2,0);
    const y = size/2 + vertices.reduce((n,v,j) => n+v[1]*weights[j]/2,0);
    const points = [0,1,2].map(k => { const angle = (-90+k*120)*Math.PI/180; return [x+Math.cos(angle)*targetRadius,y+Math.sin(angle)*targetRadius]; });
    return { id: i+1, x,y, points, width: Math.sqrt(3)*targetRadius, height:1.5*targetRadius };
  });
}
export function pointInTriangle(x: number,y: number,points: number[][]) {
  const cross=(a:number[],b:number[]) => (x-b[0])*(a[1]-b[1])-(a[0]-b[0])*(y-b[1]);
  const d=points.map((p,i)=>cross(p,points[(i+1)%3]));
  return !(d.some(n=>n<0)&&d.some(n=>n>0));
}
export function hitPyramid(x: number,y: number,size: number,turns=0) { return pyramidLayout(size,turns).find(t=>pointInTriangle(x,y,t.points))?.id ?? null; }