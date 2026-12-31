// Engine-independent exact reader and vertical contact query for LIPLINE CFD2.
// The renderer can vary; the lower support and detached roof remain distinct.
using System;
using System.IO;
using System.IO.Compression;
using System.Text;

namespace Lipline.Native {
  [Serializable] public sealed class FrameHeader { public int frame; public double time; public int verts, tris; }
  [Serializable] public sealed class ArchiveHeader { public double[] bounds; public int[] supportGrid; public int meshUnitMM; public FrameHeader[] frames; }

  public sealed class Sample { public bool valid; public double lower, upper, aperture; }
  public sealed class Flow { public double ux,uy,uz,pressure; }
  public sealed class RecordedFrame {
    public int Number, Count;
    public double Time;
    public short[] Position, Support, Top, Velocity, MotionPrev, MotionNext, Droplets;
    public ushort[] Aperture;
    public int[] Indices;
    public byte[] Aeration, Look, Foam, Impact, Forward;
    public sbyte[] Normals;
    public int FlowNX, FlowNZ;
    public float FlowX, FlowZ, FlowStep;
    internal int NX,NZ;
    internal int[] Offset,Ref;
  }

  public sealed class RecordedArchive {
    public const double Scale=2.4, OX=-5.4, OZ=23.0, Cell=.32;
    public static readonly double TimeScale=Math.Sqrt(Scale);
    public ArchiveHeader Header {get; private set;}
    public RecordedFrame[] Frames {get; private set;}
    public int Unit=>Header.meshUnitMM==0?1:Header.meshUnitMM;
    public static double WorldX(double x)=>OX+x*Scale;
    public static double WorldZ(double z)=>OZ+z*Scale;
    public static double RawX(double x)=>(x-OX)/Scale;
    public static double RawZ(double z)=>(z-OZ)/Scale;
    static double Clamp(double x,double a,double b)=>Math.Max(a,Math.Min(b,x));
    static int ClampInt(int x,int a,int b)=>Math.Max(a,Math.Min(b,x));
    static double Mix(double a,double b,double t)=>a+(b-a)*t;
    static double Smooth(double a,double b,double v){double t=Clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);}
    static void Require(bool ok,string s){if(!ok)throw new InvalidDataException(s);}
    static byte[] Bytes(BinaryReader r,int n){Require(n>=0&&n<=16000000,"Invalid channel length");var b=r.ReadBytes(n);Require(b.Length==n,"Truncated channel");return b;}
    static byte[] Block(BinaryReader r)=>Bytes(r,r.ReadInt32());
    static string Magic(BinaryReader r)=>Encoding.ASCII.GetString(Bytes(r,4));
    static short[] Shorts(byte[] b){Require(b.Length%2==0,"Invalid short payload");var o=new short[b.Length/2];Buffer.BlockCopy(b,0,o,0,b.Length);return o;}
    static ushort[] UShorts(byte[] b){Require(b.Length%2==0,"Invalid unsigned short payload");var o=new ushort[b.Length/2];Buffer.BlockCopy(b,0,o,0,b.Length);return o;}
    static void End(BinaryReader r){Require(r.BaseStream.ReadByte()==-1,"Unexpected archive trailing data");}
    static BinaryReader Reader(string file)=>new BinaryReader(new GZipStream(File.OpenRead(file),CompressionMode.Decompress));
    static void CheckFrame(BinaryReader r,RecordedFrame f){Require(r.ReadInt32()==f.Number&&r.ReadInt32()==f.Count,"Companion frame mismatch");}

    public static RecordedArchive Load(string stem,Func<string,ArchiveHeader> parse) {
      Require(BitConverter.IsLittleEndian,"Little-endian platform required");
      var a=new RecordedArchive();
      using(var r=Reader(stem+".cfd.gz")){
        Require(Magic(r)=="CFD2","Expected exact CFD2 core");
        a.Header=parse(Encoding.UTF8.GetString(Block(r)));
        Require(a.Header!=null&&a.Header.bounds.Length==4&&a.Header.supportGrid.Length==2&&a.Header.frames.Length>1&&a.Header.frames.Length<=500,"Invalid manifest");
        Require(a.Unit==1||a.Unit==2,"Unsupported mesh unit");
        int cells=a.Header.supportGrid[0]*a.Header.supportGrid[1];
        a.Frames=new RecordedFrame[a.Header.frames.Length];
        for(int i=0;i<a.Frames.Length;i++){
          var h=a.Header.frames[i];var f=new RecordedFrame{Number=h.frame,Time=h.time};a.Frames[i]=f;
          using(var m=new BinaryReader(new MemoryStream(Block(r)))){
            f.Count=m.ReadInt32();int count=m.ReadInt32();
            Require(f.Count==h.verts&&count==h.tris*3&&count%3==0&&f.Count>0,"Mesh count mismatch");
            f.Position=Shorts(Bytes(m,checked(f.Count*6)));f.Indices=new int[count];
            for(int k=0;k<count;k++){int x=m.ReadInt32();Require(x>=0&&x<f.Count,"Mesh index out of range");f.Indices[k]=x;}End(m);
          }
          f.Support=Shorts(Block(r));f.Aperture=UShorts(Block(r));
          using(var v=new BinaryReader(new MemoryStream(Block(r)))){
            f.FlowNX=v.ReadInt32();f.FlowNZ=v.ReadInt32();f.FlowX=v.ReadSingle();f.FlowZ=v.ReadSingle();f.FlowStep=v.ReadSingle();
            Require(f.FlowNX>1&&f.FlowNZ>1&&f.FlowStep>0,"Velocity grid invalid");
            f.Velocity=Shorts(Bytes(v,checked(f.FlowNX*f.FlowNZ*10)));End(v);
          }
          f.Top=Shorts(Block(r));f.Aeration=Block(r);f.Droplets=Shorts(Block(r));
          Require(f.Support.Length==cells&&f.Aperture.Length==cells&&f.Top.Length==cells&&f.Aeration.Length==f.Count&&f.Droplets.Length%4==0,"Core channel mismatch");
        }End(r);
      }
      using(var r=Reader(stem+"-normals.gz")){
        Require(Magic(r)=="NRM1"&&r.ReadInt32()==a.Frames.Length,"Invalid normals");
        foreach(var f in a.Frames){CheckFrame(r,f);var b=Bytes(r,f.Count*3);f.Normals=new sbyte[b.Length];Buffer.BlockCopy(b,0,f.Normals,0,b.Length);}End(r);
      }
      using(var r=Reader(stem+"-motion.gz")){
        Require(Magic(r)=="MOT1"&&r.ReadInt32()==a.Frames.Length,"Invalid motion");
        foreach(var f in a.Frames){CheckFrame(r,f);f.MotionPrev=Shorts(Bytes(r,f.Count*6));f.MotionNext=Shorts(Bytes(r,f.Count*6));}End(r);
      }
      using(var r=Reader(stem+"-look.gz")){
        string magic=Magic(r);Require((magic=="LOK3"||magic=="LOK2")&&r.ReadInt32()==a.Frames.Length,"Invalid appearance");
        Require(Math.Abs(r.ReadSingle()-Scale)<.0001,"Wrong appearance scale");
        foreach(var f in a.Frames){
          CheckFrame(r,f);int count=r.ReadInt32();Require(count==f.FlowNX*f.FlowNZ,"Appearance cells");
          f.Look=Bytes(r,f.Count*8);f.Foam=Bytes(r,count);f.Impact=Bytes(r,count);
          if(magic=="LOK3")f.Forward=Bytes(r,a.Header.supportGrid[0]*a.Header.supportGrid[1]);
        }End(r);
      }
      return a;
    }
    public int FrameIndex(double worldTime){
      double t=worldTime/TimeScale;int lo=0,hi=Frames.Length-1;
      while(hi-lo>1){int m=(hi+lo)/2;if(Frames[m].Time<t)lo=m;else hi=m;}
      double k=Clamp((t-Frames[lo].Time)/Math.Max(1e-6,Frames[hi].Time-Frames[lo].Time),0,1);
      return k<=.5?lo:hi;
    }
    public double Outside(double x,double z){
      var b=Header.bounds;double X=RawX(x),Z=RawZ(z);
      return Math.Max(0,Math.Max(Math.Max(b[0]-X,X-b[1]),Math.Max(b[2]-Z,Z-b[3])))*Scale;
    }
    double RawPos(RecordedFrame f,int index)=>f.Position[index]*(double)Unit*.001;
    void BuildBins(RecordedFrame f){
      if(f.Offset!=null)return;
      var b=Header.bounds;int nx=(int)Math.Ceiling((b[1]-b[0])/Cell),nz=(int)Math.Ceiling((b[3]-b[2])/Cell);
      var offsets=new int[nx*nz+1];var bounds=new int[f.Indices.Length/3*4];
      Func<double,int> bx=x=>ClampInt((int)Math.Floor((x-b[0])/Cell),0,nx-1);
      Func<double,int> bz=z=>ClampInt((int)Math.Floor((z-b[2])/Cell),0,nz-1);
      for(int i=0,k=0;i<f.Indices.Length;i+=3,k+=4){
        int a=f.Indices[i]*3,c=f.Indices[i+1]*3,d=f.Indices[i+2]*3;
        int x0=bx(Math.Min(RawPos(f,a),Math.Min(RawPos(f,c),RawPos(f,d)))),x1=bx(Math.Max(RawPos(f,a),Math.Max(RawPos(f,c),RawPos(f,d))));
        int z0=bz(Math.Min(RawPos(f,a+2),Math.Min(RawPos(f,c+2),RawPos(f,d+2)))),z1=bz(Math.Max(RawPos(f,a+2),Math.Max(RawPos(f,c+2),RawPos(f,d+2))));
        bounds[k]=x0;bounds[k+1]=x1;bounds[k+2]=z0;bounds[k+3]=z1;
        for(int z=z0;z<=z1;z++)for(int x=x0;x<=x1;x++)offsets[z*nx+x+1]++;
      }
      for(int i=1;i<offsets.Length;i++)offsets[i]+=offsets[i-1];
      var refs=new int[offsets[offsets.Length-1]];var cursor=(int[])offsets.Clone();
      for(int i=0,k=0;i<f.Indices.Length;i+=3,k+=4)
        for(int z=bounds[k+2];z<=bounds[k+3];z++)for(int x=bounds[k];x<=bounds[k+1];x++)refs[cursor[z*nx+x]++]=i;
      f.NX=nx;f.NZ=nz;f.Offset=offsets;f.Ref=refs;
    }
    public Sample Contact(int frame,double x,double z){
      var f=Frames[frame];var b=Header.bounds;double X=RawX(x),Z=RawZ(z);
      if(X<=b[0]||X>=b[1]||Z<=b[2]||Z>=b[3])return new Sample();
      BuildBins(f);int bin=ClampInt((int)Math.Floor((Z-b[2])/Cell),0,f.NZ-1)*f.NX+ClampInt((int)Math.Floor((X-b[0])/Cell),0,f.NX-1);
      double lower=double.PositiveInfinity,upper=double.NegativeInfinity,roof=double.NegativeInfinity;
      for(int j=f.Offset[bin];j<f.Offset[bin+1];j++){
        int i=f.Ref[j],a=f.Indices[i]*3,c=f.Indices[i+1]*3,d=f.Indices[i+2]*3;
        double ax=RawPos(f,a),az=RawPos(f,a+2),abx=(f.Position[c]-f.Position[a])*Unit*.001,abz=(f.Position[c+2]-f.Position[a+2])*Unit*.001,acx=(f.Position[d]-f.Position[a])*Unit*.001,acz=(f.Position[d+2]-f.Position[a+2])*Unit*.001;
        double den=abx*acz-abz*acx;if(Math.Abs(den)<1e-10)continue;
        double dx=X-ax,dz=Z-az,t=(dx*acz-dz*acx)/den,u=(abx*dz-abz*dx)/den;
        if(t<-.00001||u<-.00001||t+u>1.00001)continue;
        double y=(f.Position[a+1]+t*(f.Position[c+1]-f.Position[a+1])+u*(f.Position[d+1]-f.Position[a+1]))*Unit*.001*Scale;
        if(den<0){lower=Math.Min(lower,y);upper=Math.Max(upper,y);}else roof=Math.Max(roof,y);
      }
      return double.IsInfinity(lower)?new Sample():new Sample{valid=true,lower=lower,upper=upper,aperture=Math.Max(0,roof-lower)};
    }
    public Flow VelocityAt(int frame,double x,double z){
      var f=Frames[frame];double q=Clamp((RawX(x)-f.FlowX)/f.FlowStep,0,f.FlowNX-1.00001),w=Clamp((RawZ(z)-f.FlowZ)/f.FlowStep,0,f.FlowNZ-1.00001);
      int i=(int)Math.Floor(q),j=(int)Math.Floor(w),k=(j*f.FlowNX+i)*5;double a=q-i,b=w-j;
      Func<int,double> s=n=>Mix(Mix(f.Velocity[k+n],f.Velocity[k+5+n],a),Mix(f.Velocity[k+f.FlowNX*5+n],f.Velocity[k+f.FlowNX*5+5+n],a),b);
      double decay=1-Smooth(0,2,Outside(x,z));
      return new Flow{ux=s(1)*.001*TimeScale*decay,uy=s(2)*.001*TimeScale*decay,uz=s(3)*.001*TimeScale*decay,pressure=s(4)*10*Scale};
    }
  }
}
