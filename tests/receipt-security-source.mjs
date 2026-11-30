import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
export function receiptSecuritySourceDigest(){
 const files=[...new Set(execFileSync('git',['ls-files','-co','--exclude-standard','--','app','components','lib','supabase/migrations','next.config.js','package.json','package-lock.json'],{encoding:'utf8'}).trim().split('\n'))].sort();
 const hash=createHash('sha256');for(const path of files){hash.update(path+'\0');hash.update(readFileSync(path));hash.update('\0');}return hash.digest('hex');
}
