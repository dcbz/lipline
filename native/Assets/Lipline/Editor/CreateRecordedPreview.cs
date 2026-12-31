#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
namespace Lipline.Native {
  public static class CreateRecordedPreview {
    [MenuItem("Tools/LIPLINE/Create Recorded-Wave Preview")]
    public static void Build(){
      // Add to the current scene; never overwrite an existing scene asset.
      var water=new GameObject("LIPLINE Recorded Physical Wave");
      Undo.RegisterCreatedObjectUndo(water,"LIPLINE recorded wave");
      var preview=water.AddComponent<RecordedWavePreview>();
      var shader=Shader.Find("Lipline/Recorded Water");
      if(shader!=null)water.GetComponent<MeshRenderer>().sharedMaterial=new Material(shader);
      var cam=Camera.main;
      if(cam==null){var o=new GameObject("LIPLINE Reference Chase Camera");Undo.RegisterCreatedObjectUndo(o,"LIPLINE camera");cam=o.AddComponent<Camera>();o.tag="MainCamera";}
      cam.fieldOfView=60;cam.nearClipPlane=.035f;cam.farClipPlane=600;preview.chase=cam;
      var sun=new GameObject("LIPLINE Sun");Undo.RegisterCreatedObjectUndo(sun,"LIPLINE light");var light=sun.AddComponent<Light>();light.type=LightType.Directional;light.intensity=1.3f;sun.transform.rotation=Quaternion.Euler(42,-35,0);
      Selection.activeGameObject=water;EditorSceneManager.MarkSceneDirty(water.scene);
      Debug.Log("LIPLINE reference preview created. Copy generated StreamingAssets and press Play. This is recorded playback, not native controls.");
    }
  }
}
#endif
