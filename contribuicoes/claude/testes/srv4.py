import os,sys,importlib.util,time,subprocess
base=sys.argv[1]; home=sys.argv[2]; port=int(sys.argv[3])
os.environ["HOME"]=home; os.environ["STARKOS_SHELL_DIR"]=base+"/usr/lib/starkos/shell"
spec=importlib.util.spec_from_file_location("sb",base+"/usr/lib/starkos/starkos-backend.py");sb=importlib.util.module_from_spec(spec);spec.loader.exec_module(sb)
sb._fundo_guide.update(quando=1797700000,dono="app:navegador")
p=subprocess.Popen(["sleep","300"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
sb._apps_externos["navegador"]=p; sb._apps_meta["navegador"]={"nome":"Navegador","inicio":int(time.time())}
sb._menu_definir("menu","x")
sb.ThreadingHTTPServer(("127.0.0.1",port),sb.H).serve_forever()
