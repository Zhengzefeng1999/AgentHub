import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

test('Android TLS failures keep pin, trust and hostname errors distinct from interrupted transport',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agenthub-tls-'))
 const src=fileURLToPath(new URL('../android/src/TlsFailure.java',import.meta.url))
 const bin=fs.existsSync('D:/Java/bin/javac.exe')?'D:/Java/bin/':''
 try{
  fs.writeFileSync(path.join(dir,'TestTls.java'),`
package dev.agenthub.mobile;
import java.io.*;
import java.net.SocketTimeoutException;
import java.security.cert.*;
import javax.net.ssl.*;
public class TestTls {
 static void eq(String expected,String value){
  if(!java.util.Objects.equals(expected,value))throw new AssertionError(expected+" != "+value);
 }
 static void check(String expected, Throwable cause){
  eq(expected,TlsFailure.classify(cause));
  eq(expected,TlsFailure.classify(new IOException(cause)));
 }
 public static void main(String[] args){
  check("tls",new SSLException("connection closed"));
  check("tls",new SSLHandshakeException("handshake aborted"));
  check("tls",new SSLProtocolException("stream reset"));
  check("timeout",new SSLException(new SocketTimeoutException()));
  check(null,new EOFException());
  check("certificate",new SSLPeerUnverifiedException("hostname"));
  check("certificate",new SSLHandshakeException("failed").initCause(new CertificateException("pin")));
  check("certificate",new SSLException(new CertPathValidatorException()));
  check("certificate",new SSLException(new CertificateExpiredException()));
  check("certificate",new SSLException(new CertificateNotYetValidException()));
  check("certificate",new SSLException(new CertPathBuilderException()));
  for(String op:new String[]{"create","send"}){
   eq("uncertain",TlsFailure.requestError(op,"tls"));
   eq("uncertain",TlsFailure.requestError(op,"timeout"));
   eq("certificate",TlsFailure.requestError(op,"certificate"));
  }
  eq("tls",TlsFailure.requestError("list","tls"));
 }
}`)
  fs.copyFileSync(src,path.join(dir,'TlsFailure.java'))
  const opts={cwd:dir,windowsHide:true}
  execFileSync(bin+'javac',['-encoding','UTF-8','--release','8','-d','.','TlsFailure.java','TestTls.java'],opts)
  execFileSync(bin+'java',['-cp','.','dev.agenthub.mobile.TestTls'],opts)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
