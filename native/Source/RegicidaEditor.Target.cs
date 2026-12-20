using UnrealBuildTool;
public class RegicidaEditorTarget : TargetRules
{
    public RegicidaEditorTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("Regicida");
    }
}
