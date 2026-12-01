// Do not use WHATWG URL for MongoDB multi-host connection strings.
// The MongoDB driver validates host lists, credentials and replica set syntax.
export function mongoSettings(cfg){
 const uri=cfg.MONGODB_URI, database=cfg.MONGODB_DB||'cpms';
 if(typeof uri!=='string'||!/^mongodb(?:\+srv)?:\/\/[^\s]+$/i.test(uri)||/[<>]/.test(uri)||uri.includes('#'))throw Error('MONGODB_URI must be a complete MongoDB connection string without placeholders.');
 if(!/^[a-zA-Z0-9_-]{1,63}$/.test(database)||['admin','local','config'].includes(database.toLowerCase()))throw Error('MONGODB_DB must be a dedicated application database name.');
 const query=uri.includes('?')?uri.slice(uri.indexOf('?')+1):'';
 for(const [key,value] of new URLSearchParams(query)){
  const k=key.toLowerCase();if((['tls','ssl'].includes(k)&&value.toLowerCase()!=='true')||['tlsinsecure','tlsallowinvalidcertificates','tlsallowinvalidhostnames','tlsdisablecertificaterevocationcheck','tlsdisableocspendpointcheck','tlscafile','tlscertificatekeyfile','tlscertificatekeyfilepassword'].includes(k))throw Error('MongoDB connection must use verified TLS without insecure overrides.');
 }
 return {uri,database};
}
