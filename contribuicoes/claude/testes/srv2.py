import os,sys,importlib.util
base=sys.argv[1]; home=sys.argv[2]; port=int(sys.argv[3])
os.environ["HOME"]=home; os.environ["STARKOS_SHELL_DIR"]=base+"/usr/lib/starkos/shell"
spec=importlib.util.spec_from_file_location("sb",base+"/usr/lib/starkos/starkos-backend.py");sb=importlib.util.module_from_spec(spec);spec.loader.exec_module(sb)
if len(sys.argv)>4: sb.acesso_remoto_estado=lambda *a,**k:{"estado":sys.argv[4],"nome":"starkos"}
sb.ThreadingHTTPServer(("127.0.0.1",port),sb.H).serve_forever()
