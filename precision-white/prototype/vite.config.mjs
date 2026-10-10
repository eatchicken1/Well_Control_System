import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from 'node:fs/promises';
import path from 'node:path';

// 交互预览通过该代理直接使用后端真数据；VITE_API_TARGET 可覆盖默认地址。
const apiTarget = process.env.VITE_API_TARGET || 'http://127.0.0.1:5007';

export default defineConfig({
  build: {
    outDir: "dist/client",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "127.0.0.1",
    allowedHosts: ["terminal.local"],
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
  plugins: [react(), {name:'local-design-export',configureServer(server){
    server.middlewares.use('/__design-export',async(req,res)=>{
      if(req.method!=='POST'){res.statusCode=405;res.end();return}
      try{let body='';for await(const chunk of req){body+=chunk;if(body.length>20000000)throw Error('too large')}
      const data=JSON.parse(body);if(!/^[a-z0-9-]+$/.test(data.name)||!data.png.startsWith('data:image/png;base64,'))throw Error('invalid');
      const dir=path.resolve('../screens-hd');await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,data.name+'.png'),Buffer.from(data.png.split(',')[1],'base64'));res.end('saved');
      }catch(e){res.statusCode=400;res.end(String(e.message))}
    })
  }}],
});
