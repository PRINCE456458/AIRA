import {defineConfig} from "vite";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({base:"/static/cinematic/",plugins:[tailwindcss()],build:{outDir:"../public/static/cinematic",emptyOutDir:true}});
