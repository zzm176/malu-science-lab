import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const shared=resolve(root,'../science-lab');
const require=createRequire(resolve(shared,'package.json'));
const {build}=require('esbuild');
await mkdir(resolve(root,'dist/public'),{recursive:true});
const adapt={name:'nas-auth-copy',setup(api){api.onLoad({filter:/simple\.css$/},async({path})=>{const fs=await import('node:fs/promises');const contents=await fs.readFile(path,'utf8');const postcss=require('postcss');const tailwind=require('@tailwindcss/postcss');const result=await postcss([tailwind({base:shared,optimize:true})]).process(contents,{from:path});return {contents:result.css,loader:'css'};});api.onLoad({filter:/simple-lab\.tsx$/},async({path})=>{
 let contents=await (await import('node:fs/promises')).readFile(path,'utf8');
 for(const [from,to] of [
  ['/signin-with-chatgpt?return_to=%2F','/login'],['/signout-with-chatgpt?return_to=%2F','/logout'],
  ['此网站目前为私密访问，需要获得访问权限。','请使用管理员分配的教师账号登录。'],
  ['云端已连接','NAS已连接'],['登记已保存到云端。','登记已保存。'],
  ['暂时无法连接云端。','暂时无法连接NAS。'],
  ['<LogOut size={13}/>退出登录','账号与密码</a><a href="/logout"><LogOut size={13}/>退出登录'],
 ])contents=contents.replaceAll(from,to);
 // The first footer link becomes the account entry; sign-out stays a separate link.
 contents=contents.replace('<a href="/logout" target="_top">账号与密码','<a href="/account" target="_top">账号与密码');
 return {contents,loader:'tsx'};
});}};
await build({entryPoints:[resolve(root,'src/client.tsx')],outfile:resolve(root,'dist/public/app.js'),bundle:true,minify:true,format:'esm',platform:'browser',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},alias:{'@':shared,react:resolve(shared,'node_modules/react'),'react-dom':resolve(shared,'node_modules/react-dom')},plugins:[adapt]});
await build({entryPoints:[resolve(root,'src/server.ts')],outfile:resolve(root,'dist/server.mjs'),bundle:true,minify:false,format:'esm',platform:'node',target:'node24'});
await build({entryPoints:[resolve(root,'src/manage.ts')],outfile:resolve(root,'dist/manage.mjs'),bundle:true,format:'esm',platform:'node',target:'node24'});
await copyFile(resolve(root,'src/account.css'),resolve(root,'dist/public/account.css'));
await copyFile(resolve(shared,'public/favicon.svg'),resolve(root,'dist/public/favicon.svg'));
await writeFile(resolve(root,'dist/public/index.html'),'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#315e4a"><title>实验室使用登记</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>');
console.log('NAS client and server built.');
