Shader "Lipline/Recorded Water" {
  Properties { _Deep("Deep water",Color)=(.007,.058,.08,1) _Lip("Transmitted light",Color)=(.035,.50,.41,1) _Foam("Foam",Color)=(.85,.94,.96,1) }
  SubShader {
    Tags {"RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" "Queue"="Geometry"}
    Pass {
      Name "RecordedPhysicalSurface"
      Tags {"LightMode"="UniversalForward"}
      Cull Off
      ZWrite On
      HLSLPROGRAM
      #pragma vertex vert
      #pragma fragment frag
      #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
      #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
      CBUFFER_START(UnityPerMaterial)
      float4 _Deep,_Lip,_Foam;
      CBUFFER_END
      struct Attributes{float4 positionOS:POSITION;float3 normalOS:NORMAL;float4 color:COLOR;float2 optics:TEXCOORD1;};
      struct Varyings{float4 positionCS:SV_POSITION;float3 p:TEXCOORD0;float3 n:TEXCOORD1;float4 color:TEXCOORD2;float2 optics:TEXCOORD3;};
      Varyings vert(Attributes v){Varyings o;o.p=TransformObjectToWorld(v.positionOS.xyz);o.positionCS=TransformWorldToHClip(o.p);o.n=TransformObjectToWorldNormal(v.normalOS);o.color=v.color;o.optics=v.optics;return o;}
      float hash(float3 p){p=frac(p*.1031);p+=dot(p,p.yzx+33.33);return frac((p.x+p.y)*p.z);}
      float noise(float3 p){float3 i=floor(p),f=frac(p),u=f*f*(3-2*f);
        float a=lerp(lerp(hash(i),hash(i+float3(1,0,0)),u.x),lerp(hash(i+float3(0,1,0)),hash(i+float3(1,1,0)),u.x),u.y);
        float b=lerp(lerp(hash(i+float3(0,0,1)),hash(i+float3(1,0,1)),u.x),lerp(hash(i+float3(0,1,1)),hash(i+float3(1,1,1)),u.x),u.y);return lerp(a,b,u.z);}
      half4 frag(Varyings i):SV_Target{
        float3 n=normalize(i.n),eye=normalize(GetCameraPositionWS()-i.p);if(dot(n,eye)<0)n=-n;
        Light light=GetMainLight();float3 sun=normalize(light.direction);
        // Fixed metric world coordinates avoid the old roof/face seam.
        float3 q=i.p*float3(.78,.90,1.42)+float3(.1,-.15,.44)*_Time.y;
        float coarse=noise(q*.65),detail=noise(q*4.6),white=noise(q*19);
        float sheet=saturate(i.color.b),thick=max(.07,i.optics.x)*lerp(1,max(.28,abs(n.y)),sheet);
        float3 transmission=exp(-float3(1.45,.36,.25)*thick/max(.35,abs(dot(n,sun))));
        float fres=.02+.98*pow(1-saturate(dot(n,eye)),5);
        float3 water=lerp(_Deep.rgb,_Lip.rgb,transmission.g*.72+coarse*.13);
        water+=transmission*float3(.035,.11,.07)*sheet;
        float3 sky=lerp(float3(.34,.56,.62),float3(.12,.29,.48),saturate(reflect(-eye,n).y));
        float3 col=lerp(water,sky,fres*(1-sheet*.65));col*=.82+.25*detail;
        float foam=smoothstep(.11,.65,i.color.r*1.9+(detail-.5)*.42+(white-.5)*.15);
        float3 froth=_Foam.rgb*(.65+.26*coarse+.17*white);col=lerp(col,froth,foam);
        float glint=pow(saturate(dot(reflect(-eye,n),sun)),80)*(1-sheet)*.72;col+=light.color*glint;
        return half4(col,1);
      }
      ENDHLSL
    }
  }
}
