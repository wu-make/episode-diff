// Deterministic kinematic demonstration. All distances below are in metres.
// This file is used to generate the downloadable recordings, not by the app.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, f) => a + (b - a) * f;
const smooth = t => t * t * (3 - 2 * t);
const fraction = (t, a, b) => smooth(Math.max(0, Math.min(1, (t - a) / (b - a))));
const through = (keys, t) => {
  if (t <= keys[0][0]) return [...keys[0][1]];
  for (let i = 1; i < keys.length; i++) {
    const [a, p] = keys[i - 1], [b, q] = keys[i];
    if (t <= b) return p.map((value, j) => mix(value, q[j], fraction(t, a, b)));
  }
  return [...keys.at(-1)[1]];
};
const pick = [-.097, .014, .014];
const handover = [0, .067, .005];
const place = [.097, .014, -.012];
const gripOffset = .025;
export const fps = 24;
export function schedule(run) {
  const delay = run === 'b' ? .75 : 0;
  const correction = run === 'b' ? 1.5 : 0;
  return { delay, correction, grasp: 2 + delay, handoff: 5.5 + delay,
    release: 8.5 + delay + correction, end: 10.5 + delay + correction };
}

export function sample(run, frame) {
  const t = frame / fps, plan = schedule(run), u = t - plan.delay;
  const transit = 2.75 + plan.correction, drop = 5.5 + transit;
  const leftAt = p => [p[0] - gripOffset, p[1], p[2]];
  const rightAt = p => [p[0] + gripOffset, p[1], p[2]];
  const leftKeys = [[0, [-.136, .057, .024]], [1.38, leftAt(pick)], [2.05, leftAt(pick)],
    [2.95, leftAt([pick[0], .056, pick[2]])], [4.75, leftAt(handover)],
    [5.85, leftAt(handover)], [7, [-.100, .081, -.026]], [8, [-.129,.073,-.027]]];
  const incomingRight = [[0, [.113,.078,-.037]], [2.25,[.113,.078,-.037]],
    [3.65, [.082,.075,-.015]], [4.95, rightAt(handover)], [5.5, rightAt(handover)]];
  let right = through(incomingRight, u);
  if (u > 5.5) {
    const p = Math.max(0, Math.min(1, (u - 5.5) / transit));
    const f = fraction(p, .07, .86);
    const sideways = run === 'b' ? .044 * Math.sin(Math.PI * f) ** 2 : 0;
    right = [mix(handover[0], place[0], f) + gripOffset,
      mix(handover[1], .070, f) - (.070 - place[1]) * fraction(p, .71, 1),
      mix(handover[2], place[2], f) + sideways];
  }
  if (u >= drop + .38) right = through([[drop + .38, rightAt(place)],
    [drop + 1.35, [.150,.061,-.007]], [drop + 2.25,[.146,.075,-.036]]], u);
  const left = through(leftKeys, u);
  const leftJaw = .9 - .9 * fraction(u, 1.38, 2) + .9 * fraction(u, 5.5, 5.85);
  const rightJaw = .9 - .9 * fraction(u, 4.95, 5.5) + .9 * fraction(u, drop, drop + .25);
  let load = pick;
  if (t >= plan.grasp && t < plan.handoff) load = [left[0] + gripOffset, left[1], left[2]];
  if (t >= plan.handoff && t < plan.release) load = [right[0] - gripOffset, right[1], right[2]];
  if (t >= plan.release) load = place;
  const event = ['grasp','handoff','release'].find(key => frame === Math.round(plan[key] * fps)) || '';
  return {t, left, right, leftJaw, rightJaw, load, event};
}

function makeMaterial(color, metalness = .5, roughness = .37) {
  return new THREE.MeshStandardMaterial({color, metalness, roughness});
}
const materials = {
  plate: makeMaterial(0x30444d,.42,.50), frame: makeMaterial(0x697b7c,.56,.36),
  silver: makeMaterial(0xbdc9c8,.82,.28), bright: makeMaterial(0xd1d9d8,.92,.23),
  alloy: makeMaterial(0x8e9c9d,.75,.32), shell: makeMaterial(0xaebbb9,.52,.35),
  dark: makeMaterial(0x293538,.66,.39), charcoal: makeMaterial(0x172428,.50,.40),
  trim: makeMaterial(0x101819,.22,.51), teal: makeMaterial(0x348588,.55,.29),
  blue: makeMaterial(0x486993,.58,.31), gold: makeMaterial(0xf19b31,.62,.30),
  brass: makeMaterial(0xc58835,.70,.32), groove: makeMaterial(0x1f2d30,.12,.65),
};
let scene;
function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const obj = new THREE.Mesh(geometry, material);
  obj.position.set(x,y,z); obj.castShadow = true; obj.receiveShadow = true; parent.add(obj);
  return obj;
}
function box(parent, x,y,z, w,h,d, material, edge = .0007) {
  return mesh(parent, new RoundedBoxGeometry(w,h,d,1,Math.min(edge, w*.24,h*.24,d*.24)), material,x,y,z);
}
function cylinder(parent,x,y,z,r,h,material,segments=28,axis='y',radiusBottom=r) {
  const m = mesh(parent, new THREE.CylinderGeometry(r, radiusBottom,h,segments),material,x,y,z);
  if (axis === 'x') m.rotation.z = -Math.PI/2;
  if (axis === 'z') m.rotation.x = Math.PI/2;
  return m;
}
function ring(parent,x,y,z,r,thickness,material) {
  const m = mesh(parent, new THREE.TorusGeometry(r,thickness,10,72),material,x,y,z);
  m.rotation.x = Math.PI/2;
  return m;
}
function screw(parent,x,y,z,r = .00165) {
  cylinder(parent,x,y,z,r,r*.40,materials.bright,18);
  cylinder(parent,x,y + r*.225,z,r*.47,r*.075,materials.groove,6);
}
function canvasLayer(width,height,paint) {
  const surface = document.createElement('canvas'); surface.width = width; surface.height = height;
  paint(surface.getContext('2d'),width,height);
  const tex = new THREE.CanvasTexture(surface); tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8; return tex;
}
function decal(parent, x,y,z,w,d,texture) {
  const mat = new THREE.MeshBasicMaterial({map:texture, transparent:true,depthWrite:false,
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1, toneMapped:false});
  const obj = new THREE.Mesh(new THREE.PlaneGeometry(w,d),mat);
  obj.rotation.x = -Math.PI/2; obj.position.set(x,y,z);parent.add(obj);return obj;
}
function radialShadow() {
  return canvasLayer(128,128,(ctx,w,h) => {
    const grad = ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
    grad.addColorStop(0,'rgba(5,12,15,.70)'); grad.addColorStop(.38,'rgba(5,12,15,.45)');
    grad.addColorStop(1,'rgba(5,12,15,0)');ctx.fillStyle = grad;ctx.fillRect(0,0,w,h);
  });
}

function stage(shadow) {
  box(scene,0,-.022,0,.77,.028,.53,materials.charcoal,.005);
  box(scene,0,-.0085,0,.685,.013,.40,materials.frame,.004);
  box(scene,0,-.002,0,.68,.004,.396,materials.plate,.002);
  const engraving = canvasLayer(1700,990,(ctx,w,h) => {
    const px = w/.68, X = m => w/2+m*px, Z = m => h/2+m*px;
    const line = (x,y,x1,y1,color,width) => {
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
      ctx.moveTo(X(x),Z(y));ctx.lineTo(X(x1),Z(y1));ctx.stroke();
    };
    // Printed fiducials and a 10 mm grid on the physical work plate.
    for (let i=-32;i<=32;i++) for (let j=-18;j<=18;j++) {
      const major = i % 5 === 0 && j % 5 === 0, r = major ? .00108 : .00031;
      line(i*.01-r,j*.01,i*.01+r,j*.01,'rgba(163,194,192,.38)',1);
      line(i*.01,j*.01-r,i*.01,j*.01+r,'rgba(163,194,192,.38)',1);
    }
    for(let tick=-9;tick<=9;tick++){
      const start=.089, end=start+(tick%5===0?.0043:.0023);
      line(tick*.01,start,tick*.01,end,'rgba(190,210,206,.53)',1.7);
    }
    line(-.09,.089,.09,.089,'rgba(219,229,219,.48)',1.3);
    ctx.font = '600 12px monospace';ctx.textAlign='center';ctx.fillStyle='rgba(214,229,220,.85)';
    for (const t of [-50,0,50])ctx.fillText(String(t),X(t/1000),Z(.101));
    ctx.textAlign='left';ctx.font='13px monospace';ctx.fillText('mm',X(.096),Z(.093));
    for(const [pos,label] of [[pick,'01  PICK'],[place,'02  PLACE']]) {
      ctx.font = '600 15px monospace';ctx.fillStyle='rgba(207,224,217,.85)';ctx.textAlign='center';
      ctx.fillText(label,X(pos[0]),Z(pos[2]+.048));
    }
    const corners = [[-.164,-.081,1,1],[.164,-.081,-1,1],[-.164,.116,1,-1],[.164,.116,-1,-1]];
    for(const [x,z,dx,dz] of corners) {
      line(x,z,x+.013*dx,z,'rgba(220,233,222,.65)',2);line(x,z,x,z+.012*dz,'rgba(220,233,222,.65)',2);
    }
  });
  decal(scene,0,.00009,0,.68,.396,engraving);
  // Mounting holes in the aluminium bench grid.
  for (let i=-6; i<=6; i++) for(let j=-3;j<=3;j++) {
    const x = i*.05, z=j*.05;
    if (Math.abs(x)<.155 && z > -.07 && z < .112) continue;
    cylinder(scene,x,.00012,z,.0031,.00022,materials.alloy,20);
    cylinder(scene,x,.00029,z,.0024,.00018,materials.groove,18);
    cylinder(scene,x,.00040,z,.00185,.00012,materials.trim,14);
  }
  for(const [station, pos] of [pick, place].entries()) {
    const [x,,z]=pos;
    decal(scene,x,.00028,z,.096,.082,shadow);
    box(scene,x,.0018,z,.077,.003,.063,materials.charcoal,.003);
    cylinder(scene,x,.0041,z,.031,.002,materials.alloy,64);
    cylinder(scene,x,.0055,z,.0275,.0013,materials.dark,64);
    ring(scene,x,.0060,z,.0228,.00055,station ? materials.brass:materials.teal);
    cylinder(scene,x,.0065,z,.0075,.0016,materials.bright,36);
    cylinder(scene,x,.0076,z,.0043,.0011,materials.groove,24);
    for(const dx of [-.032,.032])for (const dz of [-.025,.025])screw(scene,x+dx,.0037,z+dz,.0018);
  }
}

function payload() {
  const group = new THREE.Group();scene.add(group);
  const shape = new THREE.Shape();
  shape.absarc(0,0,.0234,0,2*Math.PI,false);
  const opening = new THREE.Path();opening.absarc(0,0,.0114,0,2*Math.PI,true);shape.holes.push(opening);
  const geo = new THREE.ExtrudeGeometry(shape,{depth:.0118,bevelSize:.0012,
    bevelThickness:.0011,bevelSegments:3,curveSegments:40});
  geo.rotateX(-Math.PI/2);geo.translate(0,-.0059,0);mesh(group,geo,materials.gold);
  ring(group,0,.00692,0,.0178,.00047,materials.brass);
  for(const sign of [-1,1])box(group,sign*.022,0,0,.011,.011,.013,materials.gold,.0013);
  return group;
}
function gripper(side) {
  const group=new THREE.Group();scene.add(group);
  if(side==='right')group.rotation.y=Math.PI;
  const {silver,bright,alloy,dark,charcoal,trim,shell}=materials;
  const band=side==='left'?materials.teal:materials.blue;
  // Two carriages on a linear rail actuate the replaceable fingertip inserts.
  box(group,-.044,0,0,.036,.021,.047,dark,.0036);
  box(group,-.045,.011,0,.031,.004,.042,shell,.001);
  box(group,-.050,.0132,0,.015,.0012,.031,alloy);
  for(const z of [-.0155,.0155])screw(group,-.037,.0134,z);
  for(const z of [-.016,.016])screw(group,-.055,.0134,z);
  for(const z of [-.013,.013]) {
    box(group,-.041,.0147,z,.020,.0014,.0014,dark,.00018);
  }
  box(group,-.061,0,0,.007,.023,.049,charcoal,.0019);
  cylinder(group,-.072,0,0,.018,.019,silver,36,'x');
  cylinder(group,-.064,0,0,.019,.003,band,36,'x');
  for(const x of [-.067,-.079,-.083])cylinder(group,x,0,0,.0184,.0014,dark,36,'x');
  cylinder(group,-.090,0,0,.0156,.016,trim,36,'x');
  for(let i=0;i<5;i++)cylinder(group,-.086-i*.0024,0,0,.0167,.0010,charcoal,36,'x');
  const fingers=[-1,1].map(s => {
    const g=new THREE.Group();group.add(g);
    box(g,-.025,0,0,.026,.012,.008,alloy,.0011);
    box(g,-.012,0,0,.022,.009,.0054,charcoal,.0010);
    box(g,-.002,0,-s*.0011,.009,.0086,.0035,dark,.0006);
    for(let i=0;i<5;i++) box(g,-.005+i*.0018,0,-s*.0028,.00055,.0052,.0004,trim,.0001);
    screw(g,-.024,.0063,0,.00165);
    return g;
  });
  const base=V(side==='left'?-.252:.252,.047,-.086);
  cylinder(scene,base.x,.006,base.z,.039,.010,charcoal,48);
  cylinder(scene,base.x,.022,base.z,.028,.024,alloy,48);
  cylinder(scene,base.x,.034,base.z,.031,.007,band,48);
  for(const angle of [0,120,240]){
    const a = angle*Math.PI/180;screw(scene,base.x+Math.cos(a)*.033,.0115,
      base.z+Math.sin(a)*.033,.0022);
  }
  function joint(radius) {
    const g=new THREE.Group();scene.add(g);
    cylinder(g,0,0,0,radius,radius*1.14,charcoal,40,'z');
    for(const s of [-1,1]){
      cylinder(g,0,0,s*radius*.60,radius*.90,radius*.13,alloy,40,'z');
      cylinder(g,0,0,s*radius*.69,radius*.66,radius*.09,band,36,'z');
      cylinder(g,0,0,s*radius*.75,radius*.41,radius*.07,bright,30,'z');
      cylinder(g,0,0,s*radius*.797,radius*.16,radius*.04,trim,6,'z');
    }
    return g;
  }
  const shoulder=joint(.024),elbow=joint(.021),wrist=joint(.017);
  shoulder.position.copy(base);
  function link(length,width) {
    const g=new THREE.Group();scene.add(g);
    box(g,0,0,0,length,width*.91,width,shell,width*.22);
    box(g,0,width*.43,0,length*.66,width*.14,width*.76,alloy,width*.065);
    for(const s of [-1,1]) {
      box(g,0,0,s*width*.50,length*.70,width*.28,width*.065,dark,width*.08);
      box(g,0,0,s*width*.532,length*.50,width*.058,width*.025,band,width*.014);
    }
    return g;
  }
  const upperLength=.119,lowerLength=.120;
  const upper=link(upperLength,.031),lower=link(lowerLength,.025);
  const axis=V(1,0,0), bias=V(0,1,-.63);
  function positionLink(obj,a,b) {
    obj.position.copy(a).lerp(b,.5);
    obj.quaternion.setFromUnitVectors(axis,b.clone().sub(a).normalize());
  }
  return (pos,jaw) => {
    group.position.fromArray(pos);
    fingers.forEach((g,i) => {g.position.z=(i?1:-1)*(.0086+.0114*jaw);});
    const wristPos=V((side==='left'?-.100:.100)+pos[0],pos[1],pos[2]);
    const delta=wristPos.clone().sub(base),length=delta.length(),unit=delta.normalize();
    const perp=bias.clone().addScaledVector(unit,-bias.dot(unit)).normalize();
    const foot=(upperLength**2-lowerLength**2+length**2)/(2*length);
    const apex=base.clone().addScaledVector(unit,foot).addScaledVector(perp,
      Math.sqrt(Math.max(0,upperLength**2-foot**2)));
    elbow.position.copy(apex);wrist.position.copy(wristPos);
    positionLink(upper,base,apex);positionLink(lower,apex,wristPos);
  };
}

export function createScene(canvas, width, height) {
  scene=new THREE.Scene();scene.background=new THREE.Color(0x26373b);
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(width,height,false);renderer.setPixelRatio(1);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.96;
  const pmrem=new THREE.PMREMGenerator(renderer);const studio=new RoomEnvironment();
  const env=pmrem.fromScene(studio,.04);scene.environment=env.texture;scene.environmentIntensity=.84;
  studio.dispose();pmrem.dispose();
  const camera=new THREE.PerspectiveCamera(37.2,width/height,.025,3);
  camera.position.set(.013,.343,.300);camera.lookAt(0,.042,-.008);
  const sky=new THREE.HemisphereLight(0xdcecf6,0x698377,.92);scene.add(sky);
  const key=new THREE.DirectionalLight(0xfff3df,2.55);
  key.position.set(-.21,.50,.24);scene.add(key);key.castShadow=true;
  key.shadow.mapSize.set(1536,1536);Object.assign(key.shadow.camera,{left:-.32,right:.32,top:.24,bottom:-.24,near:.05,far:1.2});
  key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=.00028;key.shadow.bias=-.00014;
  const edge=new THREE.DirectionalLight(0xc5e7ff,1.15);edge.position.set(.13,.19,-.32);scene.add(edge);
  const shade=radialShadow();stage(shade);const ringLoad=payload();
  const left=gripper('left'),right=gripper('right');
  const shadow=decal(scene,0,.00035,0,.082,.068,shade);
  return (run,frame) => {
    const row=sample(run,frame);
    left(row.left,row.leftJaw);right(row.right,row.rightJaw);ringLoad.position.fromArray(row.load);
    shadow.position.set(row.load[0],.00035,row.load[2]);shadow.material.opacity=.67-row.load[1]*3;
    const scale=.7+row.load[1]*6;shadow.scale.set(scale,scale,1);
    renderer.render(scene,camera);return row;
  };
}
