// Unity 6 URP visual comparison, not a port of the interactive board solver.
// Load the exact LIPLINE CFD2 wave, keep its lower and roof triangle contacts,
// and replay the measured browser trajectory. Native phone profiling comes later.
using System;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;
namespace Lipline.Native {
  [Serializable] public sealed class TraceHeader { public string recording; public float scale; public TraceFrame[] frames; }
  [Serializable] public sealed class TraceFrame { public float time,waveTime,x,y,z,yaw,bank,pitch,progress,air,points; public string trick; }

  [RequireComponent(typeof(MeshFilter),typeof(MeshRenderer))]
  public sealed class RecordedWavePreview : MonoBehaviour {
    public Transform hero;
    public Animator poseAnimator;
    public string invertState="Invert_Pose_Local_1s";
    public float heroYawOffset=180;
    public Camera chase;
    public bool loop=true;
    public float playbackRate=1;
    RecordedArchive archive;
    TraceHeader trace;
    Mesh mesh;
    Vector3[] vertices,normals;
    Color[] optical;
    Vector2[] opticalDepth;
    int active=-1;
    float clock;
    void Start(){
      try{
        // Desktop/editor StreamingAssets uses files. Android/iOS transport
        // and memory profiling are explicit future native release gates.
        string folder=Path.Combine(Application.streamingAssetsPath,"Lipline");
        archive=RecordedArchive.Load(Path.Combine(folder,"aframe-multi"),s=>JsonUtility.FromJson<ArchiveHeader>(s));
        trace=JsonUtility.FromJson<TraceHeader>(File.ReadAllText(Path.Combine(folder,"golden-replay.json")));
        if(trace==null||trace.recording!="aframe-multi"||trace.frames==null||trace.frames.Length<2)throw new InvalidDataException("Wrong reference recording.");
        mesh=new Mesh{name="Recorded physical wave (CFD2)"};mesh.indexFormat=IndexFormat.UInt32;mesh.MarkDynamic();GetComponent<MeshFilter>().mesh=mesh;
        if(chase==null)chase=Camera.main;Draw(0,true);
      }catch(Exception e){Debug.LogError("LIPLINE native preview could not load: "+e.Message,this);enabled=false;}
    }
    void Update(){
      if(archive==null||trace==null)return;
      clock+=Time.deltaTime*Mathf.Max(0,playbackRate);
      float end=trace.frames[trace.frames.Length-1].time;
      bool restart=clock>end&&loop;if(restart)clock=0;else clock=Mathf.Min(clock,end);
      #if ENABLE_LEGACY_INPUT_MANAGER
      if(Input.GetKeyDown(KeyCode.R)){clock=0;restart=true;}
      #endif
      Draw(clock,restart);
    }
    TraceFrame Pair(float t,out TraceFrame b,out float alpha){
      int lo=0,hi=trace.frames.Length-1;while(hi-lo>1){int mid=(hi+lo)/2;if(trace.frames[mid].time<t)lo=mid;else hi=mid;}
      var a=trace.frames[lo];b=trace.frames[hi];alpha=Mathf.Clamp01((t-a.time)/Mathf.Max(.00001f,b.time-a.time));return a;
    }
    void Draw(float t,bool snap){
      var a=Pair(t,out var b,out var k);float waveTime=Mathf.Lerp(a.waveTime,b.waveTime,k);
      var position=new Vector3(Mathf.Lerp(a.x,b.x,k),Mathf.Lerp(a.y,b.y,k),Mathf.Lerp(a.z,b.z,k));
      float yaw=Mathf.LerpAngle(a.yaw*Mathf.Rad2Deg,b.yaw*Mathf.Rad2Deg,k),bank=Mathf.Lerp(a.bank,b.bank,k);
      float pitch=Mathf.Lerp(a.pitch,b.pitch,k);
      int index=archive.FrameIndex(waveTime);
      var f=archive.Frames[index];bool changed=active!=index;
      if(changed){
        vertices=new Vector3[f.Count];normals=new Vector3[f.Count];optical=new Color[f.Count];opticalDepth=new Vector2[f.Count];
        for(int i=0;i<f.Count;i++){
          int p=3*i,l=8*i;normals[i]=new Vector3(f.Normals[p]/127f,f.Normals[p+1]/127f,-f.Normals[p+2]/127f).normalized;
          optical[i]=new Color(f.Look[l]/255f,f.Look[l+1]/255f,f.Look[l+2]/255f,f.Look[l+3]/255f);
          opticalDepth[i]=new Vector2((f.Look[l+4]|f.Look[l+5]<<8)*.001f,(f.Look[l+6]|f.Look[l+7]<<8)*.001f);
        }
      }
      double raw=waveTime/RecordedArchive.TimeScale;int ni=Math.Max(0,Math.Min(archive.Frames.Length-1,index+(raw<f.Time?-1:1)));double delta=archive.Frames[ni].Time-f.Time;
      float blend=delta==0?0:Mathf.Clamp((float)Math.Abs((raw-f.Time)/delta),0,.5f);short[] motion=delta<0?f.MotionPrev:f.MotionNext;
      for(int i=0;i<f.Count;i++){
        int p=3*i;float u=archive.Unit*.001f;
        var q=new Vector3((float)RecordedArchive.WorldX(f.Position[p]*u),f.Position[p+1]*u*(float)RecordedArchive.Scale,(float)RecordedArchive.WorldZ(f.Position[p+2]*u));
        // Same saved topology; fade render interpolation near the traced
        // board so physical contacts remain authoritative.
        float fade=Mathf.SmoothStep(0,1,Mathf.Clamp01((Vector3.Distance(q,position)-.65f)/.8f));
        q+=new Vector3(motion[p],motion[p+1],motion[p+2])*(.001f*(float)RecordedArchive.Scale*blend*fade);
        vertices[i]=q;
      }
      if(changed){
        mesh.Clear();mesh.vertices=vertices;mesh.normals=normals;mesh.colors=optical;mesh.uv2=opticalDepth;mesh.SetTriangles(f.Indices,0,true);active=index;
      }else{mesh.vertices=vertices;mesh.RecalculateBounds();}
      if(hero!=null){
        hero.position=position+Vector3.up*.105f;hero.rotation=Quaternion.Euler(-pitch*Mathf.Rad2Deg,yaw+heroYawOffset,bank*Mathf.Rad2Deg);
        if(poseAnimator!=null&&a.trick=="invert"){
          poseAnimator.Play(invertState,0,Mathf.Clamp01(Mathf.Lerp(a.progress,b.progress,k)));poseAnimator.Update(0);
        }
      }
      if(chase!=null){
        Vector3 target=position+Vector3.up*.45f;
        Vector3 desired=position+Quaternion.Euler(0,yaw,0)*new Vector3(.8f,1.5f,-4.5f);
        chase.transform.position=snap?desired:Vector3.Lerp(chase.transform.position,desired,1-Mathf.Exp(-Time.deltaTime*6));
        chase.transform.LookAt(target+Quaternion.Euler(0,yaw,0)*Vector3.forward*1.5f,Vector3.up);
      }
      // Exact lower/upper contact remains available via archive.Contact.
      // The production board controller and safe camera planners still
      // need a real port. Do not call this a native playable heat yet.
    }
    void OnDestroy(){if(mesh!=null)Destroy(mesh);}
  }
}
