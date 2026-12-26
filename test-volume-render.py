import ctypes as C, os, json,sys, numpy as np
from PIL import Image
os.environ['EGL_PLATFORM']='surfaceless';os.environ['LIBGL_ALWAYS_SOFTWARE']='1';os.environ['MESA_SHADER_CACHE_DISABLE']='true'
E=C.CDLL('libEGL.so.1');G=C.CDLL('libGLESv2.so.2')
I=C.c_int;U=C.c_uint;F=C.c_float;P=C.c_void_p;S=C.c_size_t
def fn(lib,n,ret,args):
 f=getattr(lib,n);f.restype=ret;f.argtypes=args;return f
eglGetDisplay=fn(E,'eglGetDisplay',P,[P]);eglInitialize=fn(E,'eglInitialize',U,[P,C.POINTER(I),C.POINTER(I)])
eglChooseConfig=fn(E,'eglChooseConfig',U,[P,C.POINTER(I),C.POINTER(P),I,C.POINTER(I)])
eglBindAPI=fn(E,'eglBindAPI',U,[U]);eglCreatePbufferSurface=fn(E,'eglCreatePbufferSurface',P,[P,P,C.POINTER(I)])
eglCreateContext=fn(E,'eglCreateContext',P,[P,P,P,C.POINTER(I)]);eglMakeCurrent=fn(E,'eglMakeCurrent',U,[P,P,P,P])
d=eglGetDisplay(None);a,b=I(),I();assert eglInitialize(d,C.byref(a),C.byref(b))
attr=(I*15)(0x3033,1,0x3040,4,0x3024,8,0x3023,8,0x3022,8,0x3025,24,0x3038,0,0)
cfg=P();n=I();assert eglChooseConfig(d,attr,C.byref(cfg),1,C.byref(n)) and n.value
W,H=960,540
surf=eglCreatePbufferSurface(d,cfg,(I*5)(0x3057,W,0x3056,H,0x3038));assert surf
assert eglBindAPI(0x30A0)
ctx=eglCreateContext(d,cfg,None,(I*3)(0x3098,2,0x3038));assert ctx and eglMakeCurrent(d,surf,surf,ctx)
glCreateShader=fn(G,'glCreateShader',U,[U]);glShaderSource=fn(G,'glShaderSource',None,[U,I,C.POINTER(C.c_char_p),C.POINTER(I)])
glCompileShader=fn(G,'glCompileShader',None,[U]);glGetShaderiv=fn(G,'glGetShaderiv',None,[U,U,C.POINTER(I)])
glGetShaderInfoLog=fn(G,'glGetShaderInfoLog',None,[U,I,C.POINTER(I),C.c_char_p])
glCreateProgram=fn(G,'glCreateProgram',U,[]);glAttachShader=fn(G,'glAttachShader',None,[U,U]);glLinkProgram=fn(G,'glLinkProgram',None,[U]);glGetProgramiv=fn(G,'glGetProgramiv',None,[U,U,C.POINTER(I)]);glGetProgramInfoLog=fn(G,'glGetProgramInfoLog',None,[U,I,C.POINTER(I),C.c_char_p]);glUseProgram=fn(G,'glUseProgram',None,[U])
glGetUniformLocation=fn(G,'glGetUniformLocation',I,[U,C.c_char_p]);glUniformMatrix4fv=fn(G,'glUniformMatrix4fv',None,[I,I,U,C.POINTER(F)]);glUniform1f=fn(G,'glUniform1f',None,[I,F]);glUniform3f=fn(G,'glUniform3f',None,[I,F,F,F]);glGetAttribLocation=fn(G,'glGetAttribLocation',I,[U,C.c_char_p]);glEnableVertexAttribArray=fn(G,'glEnableVertexAttribArray',None,[U]);glDisableVertexAttribArray=fn(G,'glDisableVertexAttribArray',None,[U]);glVertexAttribPointer=fn(G,'glVertexAttribPointer',None,[U,I,U,U,I,P]);glGenBuffers=fn(G,'glGenBuffers',None,[I,C.POINTER(U)]);glBindBuffer=fn(G,'glBindBuffer',None,[U,U]);glBufferData=fn(G,'glBufferData',None,[U,S,P,U]);glDrawElements=fn(G,'glDrawElements',None,[U,I,U,P]);glDrawArrays=fn(G,'glDrawArrays',None,[U,I,I]);glViewport=fn(G,'glViewport',None,[I,I,I,I]);glEnable=fn(G,'glEnable',None,[U]);glDisable=fn(G,'glDisable',None,[U]);glClearColor=fn(G,'glClearColor',None,[F,F,F,F]);glClear=fn(G,'glClear',None,[U]);glReadPixels=fn(G,'glReadPixels',None,[I,I,I,I,U,U,P]);glFinish=fn(G,'glFinish',None,[])
def shader(type,code):
 h=glCreateShader(type);src=C.c_char_p(code.encode());glShaderSource(h,1,C.byref(src),None);glCompileShader(h);ok=I();glGetShaderiv(h,0x8B81,C.byref(ok))
 if not ok.value:
  log=C.create_string_buffer(8192);glGetShaderInfoLog(h,8192,None,log);raise ValueError(log.value.decode())
 return h
def program(v,f):
 p=glCreateProgram();glAttachShader(p,shader(0x8B31,v));glAttachShader(p,shader(0x8B30,f));glLinkProgram(p);ok=I();glGetProgramiv(p,0x8B82,C.byref(ok))
 if not ok.value:
  log=C.create_string_buffer(8192);glGetProgramInfoLog(p,8192,None,log);raise ValueError(log.value.decode())
 return p
def buf(target,arr):
 h=U();glGenBuffers(1,C.byref(h));glBindBuffer(target,h.value);glBufferData(target,arr.nbytes,arr.ctypes.data,0x88E4);return h
def draw(p,attrs,indices=None):
 glUseProgram(p)
 locs=[];bufs=[]
 for name,sz,data in attrs:
  loc=glGetAttribLocation(p,name.encode())
  if loc<0:continue
  arr=np.array(data,dtype=np.float32);bufs.append(buf(0x8892,arr));glEnableVertexAttribArray(loc);glVertexAttribPointer(loc,sz,0x1406,0,0,None);locs.append(loc)
 if indices is not None:
  idx=np.array(indices,dtype=np.uint16);bufs.append(buf(0x8893,idx));glDrawElements(4,len(idx),0x1403,None)
 else:glDrawArrays(4,0,len(attrs[0][2])//attrs[0][1])
 for loc in locs:glDisableVertexAttribArray(loc)
def unif(p,data):
 glUseProgram(p)
 for name,val in data.items():
  if isinstance(val,dict):continue
  loc=glGetUniformLocation(p,name.encode())
  if loc<0:continue
  if isinstance(val,list) and len(val)==16:glUniformMatrix4fv(loc,1,0,(F*16)(*val))
  elif isinstance(val,list) and len(val)==3:glUniform3f(loc,*val)
  elif isinstance(val,list) and len(val)==4:fn(G,'glUniform4f',None,[I,F,F,F,F])(loc,*val)
  elif isinstance(val,list) and len(val)==2:fn(G,'glUniform2f',None,[I,F,F])(loc,*val)
  else:glUniform1f(loc,val)
dct=json.load(open(sys.argv[1]))
glViewport(0,0,W,H);glClearColor(.29,.57,.87,1);glClear(0x4000|0x0100);glEnable(0x0B71)
v='precision highp float;attribute vec3 position,normal;uniform mat4 projectionMatrix,viewMatrix;\n'+dct['vertex']
f='precision highp float;uniform vec3 cameraPosition;\n'+dct['fragment']
p=program(v,f);unif(p,dct['uniforms'])
draw(p,[('position',3,dct['position']),('normal',3,dct['normal']),('surf',2,dct['surf']),('flowUV',2,dct['flow']),('inner',1,dct['inner']),('ground',1,dct['ground'])],dct['index'])
if dct.get('jet'):
 jet=dct['jet'];glBlendFunc=fn(G,'glBlendFunc',None,[U,U]);glDepthMask=fn(G,'glDepthMask',None,[U])
 glEnable(0x0BE2);glBlendFunc(0x0302,0x0303);glDepthMask(0)
 jp=program('precision highp float;attribute vec3 position;uniform mat4 projectionMatrix,viewMatrix;\n'+jet['vertex'],'precision highp float;uniform vec3 cameraPosition;\n'+jet['fragment'])
 unif(jp,dct['uniforms']);draw(jp,[('position',3,jet['position']),('jetData',2,jet['data'])],jet['index'])
 if dct.get('cloud'):
  cloud=dct['cloud'];cp=program('precision highp float;attribute vec3 position;uniform mat4 projectionMatrix,viewMatrix;uniform vec3 cameraPosition;\n'+cloud['vertex'],'precision highp float;\n'+cloud['fragment'])
  unif(cp,dct['uniforms']);draw(cp,[('position',3,cloud['position']),('center',3,cloud['centers']),('puff',4,cloud['styles'])])
 glDepthMask(1);glDisable(0x0BE2)
p=program('precision highp float;attribute vec3 position,normal,color;uniform mat4 projectionMatrix,viewMatrix;varying vec3 c,n;void main(){c=color;n=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', 'precision highp float;varying vec3 c,n;void main(){float k=.55+.65*max(0.,dot(normalize(n),normalize(vec3(6.,5.,-6.))));gl_FragColor=vec4(pow(clamp(c*k,0.,1.),vec3(.67)),1.);}')
unif(p,dct['uniforms'])
if dct.get('assist'):glClear(0x0100)
if dct['rider']['p']:draw(p,[('position',3,dct['rider']['p']),('normal',3,dct['rider']['n']),('color',3,dct['rider']['c'])])
glFinish();pix=np.zeros((H,W,4),dtype=np.uint8);glReadPixels(0,0,W,H,0x1908,0x1401,pix.ctypes.data);Image.fromarray(np.flipud(pix)).save(sys.argv[2]);print('rendered actual water GLSL',sys.argv[2])
