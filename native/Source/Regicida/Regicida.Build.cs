using UnrealBuildTool;
using System.IO;

public class Regicida : ModuleRules
{
    public Regicida(ReadOnlyTargetRules target) : base(target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new [] {
            "Core", "CoreUObject", "Engine", "InputCore", "Slate", "SlateCore",
            "ApplicationCore", "WebSockets", "Json", "ProceduralMeshComponent", "RenderCore", "RHI"
        });
        foreach (string pattern in new [] {"audio/*.wav", "fonts/*"})
        {
            RuntimeDependencies.Add("$(ProjectDir)/assets/" + pattern, StagedFileType.NonUFS);
        }
    }
}
