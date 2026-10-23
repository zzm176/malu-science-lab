import { spawn } from 'node:child_process';
const daemon=spawn('/usr/local/bin/tailscaled',['--tun=userspace-networking','--state=/state/tailscaled.state','--statedir=/state','--socket=/state/tailscaled.sock'],{stdio:['ignore','pipe','pipe']});
for(const stream of [daemon.stdout,daemon.stderr]){
 let pending='';stream.on('data',data=>{pending+=data.toString();let cut;while((cut=pending.indexOf('\n'))>=0){const line=pending.slice(0,cut);pending=pending.slice(cut+1);console.log(line.replace(/https:\/\/login\.tailscale\.com\/[^\s"']+/g,'[interactive login required]'));}});
}
daemon.on('exit',code=>process.exit(code??1));
process.on('SIGTERM',()=>daemon.kill('SIGTERM'));
process.on('SIGINT',()=>daemon.kill('SIGINT'));
