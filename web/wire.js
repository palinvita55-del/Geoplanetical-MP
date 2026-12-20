// Conservative structured-clone subset shared by the two ends of the game port.
// JSON only. No deserializing code or constructors chosen by the other player.
function coopWire(){
  const typed={Uint8Array,Int8Array,Uint16Array,Int16Array,Uint32Array,Int32Array,Float32Array,Float64Array,Uint8ClampedArray,BigInt64Array,BigUint64Array,DataView};
  const b64=bytes=>{
    if(typeof Buffer==='function')return Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).toString('base64');
    if(bytes.toBase64)return bytes.toBase64();
    let data='';for(let i=0;i<bytes.length;i+=16384)data+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(data);
  };
  const decode=s=>{
    if(typeof Buffer==='function'){const b=Buffer.from(s,'base64');return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}
    if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s).buffer;
    return Uint8Array.from(atob(s),x=>x.charCodeAt(0)).buffer;
  };
  function replacer(key,v){
    if(v===null)return null;
    if(v instanceof ArrayBuffer)return {__gc:'bytes',v:b64(new Uint8Array(v))};
    if(ArrayBuffer.isView(v))return {__gc:v.constructor.name,v:b64(new Uint8Array(v.buffer,v.byteOffset,v.byteLength))};
    if(v instanceof Map)return {__gc:'map',v:[...v]};
    if(v instanceof Set)return {__gc:'set',v:[...v]};
    if(typeof v==='number'&&!Number.isFinite(v))return {__gc:'number',v:String(v)};
    if(typeof v==='bigint')return {__gc:'bigint',v:String(v)};
    if(typeof v==='string'&&this[key] instanceof Date)return {__gc:'date',v};
    return v;
  }
  function reviver(k,x){
    if(!x||typeof x!=='object'||!Object.hasOwn(x,'__gc'))return x;
    const t=x.__gc,v=x.v;
    if(t==='map')return new Map(v);
    if(t==='set')return new Set(v);
    if(t==='bytes')return decode(v);
    if(t==='number')return Number(v);
    if(t==='bigint')return BigInt(v);
    if(t==='date')return new Date(v);
    if(Object.hasOwn(typed,t))return new typed[t](decode(v));
    throw Error('Неподдерживаемое сообщение игры');
  }
  // Skip the per-property reviver on plain messages. Escaped property names
  // (including a Unicode escape spelling "__gc") still take the full path.
  function unpack(s){
    if(typeof s==='string'&&!s.includes('"__gc"')&&!s.includes('\\u'))return JSON.parse(s);
    return JSON.parse(s,reviver);
  }
  return {pack:x=>JSON.stringify(x,replacer),unpack};
}
if(typeof module!=='undefined')module.exports=coopWire();
