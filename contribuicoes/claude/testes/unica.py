import os,sys,importlib.util,time,subprocess
os.environ["PATH"]="/home/claude/skwork/t/bin:"+os.environ["PATH"]
os.environ["HOME"]="/home/claude/skwork/t/home"
base=sys.argv[1]
spec=importlib.util.spec_from_file_location("sb",base+"/usr/lib/starkos/starkos-backend.py");sb=importlib.util.module_from_spec(spec);spec.loader.exec_module(sb)
sb.iniciar_monitor_guide=lambda:None
for k in ("_aovivo_app_frente","_menu_app_subiu","_cor_app_fechou"):
    if hasattr(sb,k): setattr(sb,k,lambda *a,**kw:None)
cmd=["flatpak","run","--user","com.discordapp.Discord"]
# 1) Discord ja aberto FORA do registro (ex.: backend reiniciou, ou abriu por outro caminho)
fora=subprocess.Popen(["setsid","-f","flatpak","run","--user","com.discordapp.Discord"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(0.5)
print("instancia de fora:",open("/tmp/fpk/com.discordapp.Discord").read().strip())
# 2) Joao abre o Discord pela home
r=sb._tentar_lancar("loja:com.discordapp.Discord",cmd,lambda c,**k:subprocess.Popen(c,**k),1.5)
print("abrir de novo ->",r)
print("no registro:",{a:getattr(p,'pid',None) for a,p in sb._externos_vivos().items()})
print("frente:",sb._frente_app())
# 3) Guide > Fechar app
t=time.time();r=sb.fechar_app_externo_detalhe(app="loja:com.discordapp.Discord");print("fechar ->",r,"%.1fs"%(time.time()-t))
time.sleep(0.3);print("flatpak ps depois:",subprocess.run(["flatpak","ps"],capture_output=True,text=True).stdout.split("\n")[1:])
