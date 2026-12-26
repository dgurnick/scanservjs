import nacl from 'tweetnacl';

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

// PyNaCl's Box.decrypt accepts the nonce followed by the authenticated box.
export function gmailSetup(publicKey, sender, password) {
  const server = Uint8Array.from(atob(publicKey), c => c.charCodeAt(0));
  const client = nacl.box.keyPair();
  const nonce = nacl.randomBytes(nacl.box.nonceLength);
  const bytes = new TextEncoder().encode(JSON.stringify({ sender, password }));
  const box = nacl.box(bytes, nonce, server, client.secretKey);
  return { action: 'configure', clientKey: encode(client.publicKey),
    credentials: encode(new Uint8Array([...nonce, ...box])) };
}
