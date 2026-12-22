/* Packs each page into one file, so a phone needs a single request to join. */
import {readFileSync as r,writeFileSync as w,mkdirSync} from 'node:fs';
mkdirSync('dist',{recursive:true});
for(const f of['index.html','play.html'])w('dist/'+f,r(f,'utf8').replace(/<script src="([^"]+)"><\/script>/g,(_,s)=>'<script>'+r(s,'utf8').replace(/<\/script/gi,'<\\/script')+'</script>'));
