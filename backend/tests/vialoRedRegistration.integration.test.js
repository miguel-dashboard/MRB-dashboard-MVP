const assert=require("node:assert/strict");
const {test}=require("node:test");
const {randomUUID,randomBytes}=require("node:crypto");
const mongoose=require("mongoose");
const app=require("../server");
const Applicant=require("../models/RecruitApplicant");
const uri=process.env.VIALO_RED_TEST_MONGODB_URI;

test("VIALO Red: HTTP y Mongo temporal, con autorización interna existente", {skip:!uri}, async t=>{
  const parsed=new URL(uri);
  assert.equal(parsed.protocol,"mongodb:");
  assert.equal(parsed.hostname,"127.0.0.1");
  assert.ok(parsed.port&&parsed.port!=="27017");
  assert.match(parsed.pathname,/^\/vialo_red_qa_[a-z0-9]+$/);
  assert.equal(parsed.username+parsed.password+parsed.search,"");
  const password=randomBytes(32).toString("hex");
  const previous=new Map(Object.keys({SESSION_SECRET:1,PANEL_ORIGIN:1,NODE_ENV:1,VIALO_IDEMPOTENCY_SECRET:1}).map(key=>[key,process.env[key]]));
  process.env.SESSION_SECRET=randomBytes(32).toString("hex");
  process.env.NODE_ENV="test";
  process.env.VIALO_IDEMPOTENCY_SECRET=randomBytes(32).toString("hex");
  t.after(async()=>{
    for(const [key,value] of previous) { if(value===undefined) delete process.env[key]; else process.env[key]=value; }
    await mongoose.disconnect();
  });
  await mongoose.connect(uri,{serverSelectionTimeoutMS:3500});
  await Applicant.init();
  assert.equal(await Applicant.countDocuments(),0);
  const server=await new Promise((resolve,reject)=>{
    const s=app.listen(0,"127.0.0.1",()=>resolve(s));s.once("error",reject);
  });
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url="http://127.0.0.1:"+server.address().port+"/api/recruit/applicants";
  const origin=new URL(url).origin;
  process.env.PANEL_ORIGIN=origin;
  const username=randomUUID();
  await require("../models/Operator").provision(username,"reclutador",password);
  const login=await fetch(origin+"/api/session/login",{method:"POST",
    headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({username,password})});
  assert.equal(login.status,200);
  const cookie=login.headers.get("set-cookie").split(";")[0];
  const dto={modoRegistro:"red",aceptaAvisoPrivacidad:true,tipoTitular:"persona",nombre:"Titular QA",
    telefono:"+56910101010",comuna:"Santiago",tipoVehiculo:"camion_3_4",carroceria:"cerrada",capacidadKg:1800,
    cantidadUnidades:1,zonasCobertura:["San Bernardo"],estadoDisponibilidad:"disponible",disponibleDesde:"2026-12-15"};
  let id, companyId;
  const send=async (method, sub, payload, opts={})=>{
    const headers={};
    if(opts.key)headers["Idempotency-Key"]=opts.key;
    if(opts.auth){headers.Cookie=cookie;headers.Origin=origin;}
    if(payload!==undefined)headers["Content-Type"]="application/json";
    const response=await fetch(url+sub,{method,headers,...(payload===undefined?{}:{body:JSON.stringify(payload)})});
    return {code:response.status,value:await response.json()};
  };
  await t.test("aviso separado, clave obligatoria y titular empresa requeridos",async()=>{
    assert.equal((await send("POST","",{...dto,aceptaAvisoPrivacidad:false},{key:randomUUID()})).code,400);
    assert.equal((await send("POST","",dto)).code,400);
    assert.equal((await send("POST","",{...dto,tipoTitular:"empresa"},{key:randomUUID()})).code,400);
    assert.equal(await Applicant.countDocuments(),0);
  });
  await t.test("concurrencia mismo intento, solo ID público, sin campaña ni documentos/fechas autoverificados",async()=>{
    const key=randomUUID();
    const payload={...dto,estadoDocumentacionRed:"verificada",disponibilidadDeclaradaEn:"2020-01-01",
      avisoPrivacidadAceptadoEn:"2020-01-01",consentimientoOportunidadesOtorgadoEn:"2020-01-01",
      whatsappOptIn:true,operacion:"Prueba no autorizada",campaignName:"Campaña no autorizada",
      utmSource:"instagram",utmMedium:"organic",utmCampaign:"furgon_qa",utmContent:"pieza_qa"};
    const now=Date.now();
    const rr=await Promise.all(Array.from({length:5},()=>send("POST","",payload,{key})));
    assert.deepEqual(rr.map(x=>x.code).sort(),[200,200,200,200,201]);
    id=rr[0].value.applicant._id;
    for(const x of rr) assert.deepEqual(x.value.applicant,{_id:id});
    const saved=await Applicant.findById(id).lean();
    assert.equal(saved.modoRegistro,"red");assert.equal(saved.etiquetaRegistro,"VIALO_RED");
    assert.equal(saved.estadoDocumentacionRed,"no_verificada");assert.equal(saved.operacion,"");assert.equal(saved.campaignName,"");
    assert.equal(saved.whatsappOptIn,false);assert.equal(saved.consentimientoOportunidades,false);
    assert.equal(saved.consentimientoOportunidadesOtorgadoEn,undefined);
    for (const field of ["utmSource","utmMedium","utmCampaign","utmContent"]) assert.equal(saved[field],"");
    assert.ok(saved.disponibilidadDeclaradaEn.getTime()>=now);assert.ok(saved.avisoPrivacidadAceptadoEn.getTime()>=now);
    const changedContact=await send("POST","",{...dto,telefono:"+56920202020"},{key});
    assert.equal(changedContact.code,409);assert.equal(changedContact.value.applicant,undefined);
    assert.equal(await Applicant.countDocuments(),1);
  });
  await t.test("dos fichas legítimas, empresa y cliente legado no se fusionan",async()=>{
    const company=await send("POST","",{...dto,tipoTitular:"empresa",nombreEmpresa:"Empresa ficticia QA",cantidadUnidades:2,
      consentimientoOportunidades:true,estadoDisponibilidad:"no_disponible",disponibleDesde:null},{key:randomUUID()});
    assert.equal(company.code,201); companyId=company.value.applicant._id;
    assert.notEqual(companyId,id);
    const saved=await Applicant.findById(companyId).lean();
    assert.equal(saved.consentimientoOportunidades,true);assert.equal(saved.whatsappOptIn,false);
    assert.equal(saved.consentimientoOportunidadesFinalidad,"FUTURAS_OPORTUNIDADES");
    assert.ok(saved.consentimientoOportunidadesOtorgadoEn instanceof Date);
    const legacy=await send("POST","",{nombre:"Anon QA antiguo",telefono:dto.telefono,operacion:"Chilexpress",utmSource:"qa"});
    assert.equal(legacy.code,201); assert.equal(legacy.value.applicant.utmSource,"qa"); assert.equal(legacy.value.applicant.consentimientoOportunidades,undefined);
    assert.equal(await Applicant.countDocuments(),3);
  });
  await t.test("listas separadas/filtros; listado público no expone registros",async()=>{
    assert.equal((await send("GET","?modoRegistro=red")).code,401);
    const filtered=await send("GET","?modoRegistro=red&estadoDisponibilidad=disponible&tipoVehiculo=camion_3_4&zonaCobertura=SAN%20BERN%C3%81RDO",undefined,{auth:true});
    assert.equal(filtered.code,200);assert.deepEqual(filtered.value.map(a=>a._id),[id]);
    assert.equal(filtered.value[0].vialoSubmissionTag,undefined);assert.equal(filtered.value[0].zonasCoberturaClaves,undefined);
    const saved=await send("GET","?modoRegistro=red",undefined,{auth:true}); assert.equal(saved.value.length,2);
    const legacy=await send("GET","",undefined,{auth:true});assert.equal(legacy.value.length,1);assert.equal(legacy.value[0].modoRegistro,undefined);
  });
  await t.test("revocación solo autenticada, estable, sin reotorgar ni pasar al pipeline anterior",async()=>{
    const red="/"+companyId;
    assert.equal((await send("PATCH",red+"/consentimiento-oportunidades",{revocar:true})).code,401);
    assert.equal((await send("PATCH",red+"/consentimiento-oportunidades",{revocar:false},{auth:true})).code,400);
    const r=await send("PATCH",red+"/consentimiento-oportunidades",{revocar:true},{auth:true}); assert.equal(r.code,200);
    const again=await send("PATCH",red+"/consentimiento-oportunidades",{revocar:true},{auth:true});
    assert.deepEqual(again.value,r.value); assert.equal(r.value.applicant.consentimientoOportunidades,false);
    assert.ok(r.value.applicant.consentimientoOportunidadesRevocadoEn);
    assert.equal((await send("PUT",red,{consentimientoOportunidades:true},{auth:true})).code,400);
    assert.equal((await send("PATCH",red+"/status",{estado:"contactado"},{auth:true})).code,404);
  });
});
