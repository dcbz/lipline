using System;
using System.IO;
using System.Text.Json;
using Lipline.Native;
[Serializable] public class Fixtures {public Fixture[] fixtures;}
[Serializable] public class Fixture {public int frame; public double x,z; public Sample contact; public Flow flow;}
public static class Program {
 static void Check(double actual,double expected,string name){if(Math.Abs(actual-expected)>1e-5)throw new Exception(name+": "+actual+" != "+expected);}
 public static void Main(string[] args){
  var opts=new JsonSerializerOptions{IncludeFields=true,PropertyNameCaseInsensitive=true};
  var a=RecordedArchive.Load(args[0],s=>JsonSerializer.Deserialize<ArchiveHeader>(s,opts));
  var fs=JsonSerializer.Deserialize<Fixtures>(File.ReadAllText(args[1]),opts).fixtures;
  int open=0;
  foreach(var f in fs){
   var c=a.Contact(f.frame,f.x,f.z);
   if(c.valid!=f.contact.valid)throw new Exception("Contact validity differs");
   if(c.valid){Check(c.lower,f.contact.lower,"lower");Check(c.upper,f.contact.upper,"upper");Check(c.aperture,f.contact.aperture,"roof");if(c.aperture>.9)open++;}
   var v=a.VelocityAt(f.frame,f.x,f.z);Check(v.ux,f.flow.ux,"ux");Check(v.uy,f.flow.uy,"uy");Check(v.uz,f.flow.uz,"uz");Check(v.pressure,f.flow.pressure,"pressure");
  }
  Console.WriteLine($"Native decoder: {a.Frames.Length} frames; {fs.Length} exact contact/flow fixtures, {open} hollow queries.");
 }
}
