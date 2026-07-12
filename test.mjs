import { JSDOM } from 'jsdom';
import fs from 'fs';

const html = fs.readFileSync('index.html','utf8');
const js = fs.readFileSync('script.js','utf8');

const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
const { window } = dom;
global.window = window; global.document = window.document;
window.devicePixelRatio = 1;
// canvas getContext stub
window.HTMLCanvasElement.prototype.getContext = () => ({
  scale(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fill(){},
  arc(){},arcTo(){},closePath(){},fillText(){},save(){},restore(){},translate(){},rotate(){},
  fillRect(){}, set fillStyle(v){}, set strokeStyle(v){}, set lineWidth(v){}, set font(v){},
  set textAlign(v){}, set textBaseline(v){}
});

const errors = [];
window.addEventListener('error', e => errors.push('window.error: '+e.message));

// run script
window.eval(js + '\n;window.__app={DB,Utils,Router,Pets,Medical,Dashboard,Stats,Agenda,Charts,Config,petById,fichaById};');
const A=window.__app;
// fire DOMContentLoaded
window.document.dispatchEvent(new window.Event('DOMContentLoaded'));

function check(name, fn){
  try{ fn(); console.log('PASS:', name); }
  catch(e){ console.log('FAIL:', name, '=>', e.message); errors.push(name+': '+e.message); }
}

const w = window;
check('seed pets=6', ()=>{ if(A.DB.pets.length!==6) throw new Error('got '+A.DB.pets.length); });
check('fichas seeded', ()=>{ if(A.DB.fichas.length!==7) throw new Error('got '+A.DB.fichas.length); });
check('reservas seeded', ()=>{ if(A.DB.reservas.length!==4) throw new Error('got '+A.DB.reservas.length); });
check('dashboard rendered KPIs', ()=>{ const n=document.querySelectorAll('[data-kpi]').length; if(n!==9) throw new Error('kpis='+n); });

// navigate all views
['pets','medical','agenda','stats','config','dashboard'].forEach(v=>{
  check('nav '+v, ()=>{ A.Router.go(v); if(A.Router.current!==v) throw new Error('current='+A.Router.current); });
});

// medical filters
check('medical filter Atendidas', ()=>{ A.Medical.filter='Atendidas'; A.Router.go('medical'); const l=A.Medical.getList(); if(!l.every(p=>p.estado==='Atendido')) throw new Error('bad filter'); });

// open ficha creates one when none open
check('openFicha creates ficha', ()=>{
  A.Medical.filter='Todas';
  const before=A.DB.fichas.length;
  A.Medical.openFicha(A.DB.pets[0].id); // pet0 has closed fichas, no open -> creates
  if(A.DB.fichas.length!==before+1) throw new Error('did not create');
  const openCount=A.DB.fichas.filter(f=>f.petId===A.DB.pets[0].id && f.estado==='Abierta').length;
  if(openCount!==1) throw new Error('open count='+openCount);
});
check('openFicha reuses open (no dup)', ()=>{
  const before=A.DB.fichas.length;
  A.Medical.openFicha(A.DB.pets[0].id);
  if(A.DB.fichas.length!==before) throw new Error('duplicated open ficha');
});

// applyResult Alta closes + Atendido
check('result Alta closes ficha', ()=>{
  const f=A.DB.fichas.find(x=>x.petId===A.DB.pets[0].id && x.estado==='Abierta');
  f.tipo='Consulta General';
  A.Medical.applyResult(f,'Alta');
  if(f.estado!=='Cerrada') throw new Error('not closed');
  if(A.petById(A.DB.pets[0].id).estado!=='Atendido') throw new Error('pet not Atendido');
});

// register pet via validate
check('validate rejects bad email', ()=>{
  const e=A.Pets.validate({nombre:'Ab',especie:'Perro',edad:'2',fecha_nac:'2020-01-01',sexo:'Macho',raza:'X1',peso:'5',color:'Cafe',prop_nombre:'Juan',prop_tel:'12345678',prop_email:'bad',prop_dir:''});
  if(!e.prop_email) throw new Error('should flag email');
});
check('validate passes good data', ()=>{
  const e=A.Pets.validate({nombre:'Ab',especie:'Perro',edad:'2',fecha_nac:'2020-01-01',sexo:'Macho',raza:'Labrador',peso:'5',color:'Cafe',prop_nombre:'Juan',prop_tel:'12345678',prop_email:'a@b.com',prop_dir:''});
  if(Object.keys(e).length) throw new Error('unexpected errs '+JSON.stringify(e));
});

// stats charts run without throwing
check('stats render+charts', ()=>{ A.Router.go('stats'); });

// id uniqueness
check('unique pet ids', ()=>{ const ids=A.DB.pets.map(p=>p.id); if(new Set(ids).size!==ids.length) throw new Error('dup'); });

check('agenda creates reservation for existing pet', ()=>{
  const before=A.DB.reservas.length;
  const res=A.Agenda.createReservation({
    petId:A.DB.pets[0].id,
    fecha:'2099-01-01',
    hora:'10:30',
    tipo:'Control',
    motivo:'Prueba existente'
  });
  if(!res || res.petId!==A.DB.pets[0].id) throw new Error('missing reservation');
  if(A.DB.reservas.length!==before+1) throw new Error('reservation not added');
});

check('agenda creates reservation for new pet', ()=>{
  const beforePets=A.DB.pets.length;
  const beforeRes=A.DB.reservas.length;
  const res=A.Agenda.createReservation({
    petData:{
      nombre:'Nube', especie:'Gato', edad:'1', fecha_nac:'2024-01-01', sexo:'Hembra', raza:'Siamés', peso:'3.2', color:'Blanco', prop_nombre:'Ana', prop_tel:'12345678', prop_email:'ana@test.com', prop_dir:'Av. Prueba 123'
    },
    fecha:'2099-01-02',
    hora:'11:00',
    tipo:'Consulta General',
    motivo:'Prueba nueva'
  });
  if(A.DB.pets.length!==beforePets+1) throw new Error('new pet not added');
  if(A.DB.reservas.length!==beforeRes+1) throw new Error('reservation not added');
  if(!res || !res.petId.startsWith('MAS-')) throw new Error('invalid new pet id');
});

console.log('\nCollected window errors:', errors.length ? errors : 'none');
process.exit(errors.length?1:0);
