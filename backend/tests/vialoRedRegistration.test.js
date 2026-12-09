const assert=require("node:assert/strict");
const {test}=require("node:test");
const {normalizarRed,camposInternosRed,readFilters}=require("../services/vialoRedRegistration");
const sample={
  modoRegistro:"red",aceptaAvisoPrivacidad:true,tipoTitular:"persona",nombre:"QA ficticio",telefono:"+56910101010",
  comuna:"Santiago",tipoVehiculo:"Camiones 3/4",carroceria:"Cerrada",capacidadKg:1800,cantidadUnidades:1,
  zonasCobertura:["  San   Bernardo ","San bernárdo","Pudahuel"],estadoDisponibilidad:"disponible",disponibleDesde:"2026-12-15",
};
test("modo red normaliza cifras, etiquetas y zonas sin otorgar consentimiento implícito",()=>{
  const {input}=normalizarRed(sample,sample.telefono);
  assert.equal(input.tipoVehiculo,"camion_3_4");
  assert.equal(input.carroceria,"cerrada");
  assert.deepEqual(input.zonasCobertura,["San Bernardo","Pudahuel"]);
  assert.deepEqual(input.zonasCoberturaClaves,["san bernardo","pudahuel"]);
  assert.equal(input.consentimientoOportunidades,false);
  assert.equal(input.operacion,undefined);
});
test("aviso obligatorio y explícito; opt-in futuro independiente y booleano",()=>{
  assert.ok(normalizarRed({...sample,aceptaAvisoPrivacidad:false},sample.telefono).message);
  assert.ok(normalizarRed({...sample,aceptaAvisoPrivacidad:"true"},sample.telefono).message);
  assert.ok(normalizarRed({...sample,consentimientoOportunidades:"true"},sample.telefono).message);
  const {input}=normalizarRed({...sample,consentimientoOportunidades:true},sample.telefono);
  assert.equal(input.consentimientoOportunidades,true);
  const now=new Date("2026-12-09T06:00:00Z");
  assert.deepEqual(camposInternosRed(input,now),{
    etiquetaRegistro:"VIALO_RED",estadoDocumentacionRed:"no_verificada",
    disponibilidadDeclaradaEn:now,avisoPrivacidadVersion:"VIALO_RED_PRIVACIDAD_V1",avisoPrivacidadAceptadoEn:now,
    consentimientoOportunidadesOtorgadoEn:now,consentimientoOportunidadesFinalidad:"FUTURAS_OPORTUNIDADES",
    consentimientoOportunidadesVersion:"VIALO_RED_OPORTUNIDADES_V1",
  });
});
test("empresa requiere nombre, capacidad y unidades válidas, fecha calendario real",()=>{
  for(const p of [{tipoTitular:"empresa"},{capacidadKg:1.2},{capacidadKg:"1800"},{capacidadKg:100001},{cantidadUnidades:0},{cantidadUnidades:251},{zonasCobertura:[]},{disponibleDesde:"2026-02-30"},{disponibleDesde:null},{carroceria:"s/d"}]){
    assert.ok(normalizarRed({...sample,...p},sample.telefono).message);
  }
  const { input }=normalizarRed({...sample,tipoTitular:"empresa",nombreEmpresa:"Transporte Ficticio QA",estadoDisponibilidad:"no_disponible",disponibleDesde:null},sample.telefono);
  assert.equal(input.nombreEmpresa,"Transporte Ficticio QA");
  assert.equal(input.disponibleDesde,null);
  assert.ok(normalizarRed({...sample,estadoDisponibilidad:"no_disponible"},sample.telefono).message);
});
test("filtro de red equivale a etiquetas normalizadas, sin mezclar modos",()=>{
  assert.deepEqual(readFilters({}),{red:false});
  assert.deepEqual(readFilters({modoRegistro:"red",zonaCobertura:" SAN  BERNÁRDO ",tipoVehiculo:"Camiones 3/4",estadoDisponibilidad:"disponible"}),{
    red:true,filters:{modoRegistro:"red",zonasCoberturaClaves:"san bernardo",tipoVehiculo:"camion_3_4",estadoDisponibilidad:"disponible"}
  });
  assert.ok(readFilters({modoRegistro:"red",estadoDisponibilidad:"otra"}).message);
});
