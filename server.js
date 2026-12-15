// Minimal static server with Range support (needed for audio/video seeking).
const http=require('http'),fs=require('fs'),path=require('path');
const root=__dirname; const port=process.env.PORT||8765;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.svg':'image/svg+xml','.ogg':'audio/ogg','.mp3':'audio/mpeg','.wav':'audio/wav','.mp4':'video/mp4','.webm':'video/webm','.osu':'text/plain; charset=utf-8','.osb':'text/plain; charset=utf-8','.woff2':'font/woff2','.ico':'image/x-icon'};
http.createServer((req,res)=>{
  let url=decodeURIComponent(req.url.split('?')[0]); if(url==='/')url='/index.html';
  const file=path.join(root,url); if(!file.startsWith(root)){res.writeHead(403);return res.end();}
  fs.stat(file,(err,st)=>{ if(err||!st.isFile()){res.writeHead(404);return res.end('not found');}
    const type=mime[path.extname(file).toLowerCase()]||'application/octet-stream';
    const range=req.headers.range; const headers={'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':'no-cache'};
    if(range){const m=/bytes=(\d*)-(\d*)/.exec(range);let s=m[1]?parseInt(m[1]):0;let e=m[2]?parseInt(m[2]):st.size-1;if(e>=st.size)e=st.size-1;
      if(s>e||s>=st.size){res.writeHead(416,{'Content-Range':`bytes */${st.size}`});return res.end();}
      headers['Content-Range']=`bytes ${s}-${e}/${st.size}`;headers['Content-Length']=e-s+1;res.writeHead(206,headers);fs.createReadStream(file,{start:s,end:e}).pipe(res);}
    else{headers['Content-Length']=st.size;res.writeHead(200,headers);fs.createReadStream(file).pipe(res);}
  });
}).listen(port,()=>console.log('WOSU! server on http://localhost:'+port));
