using UnrealBuildTool;
public class RegicidaTarget : TargetRules
{
    public RegicidaTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("Regicida");
    }
}
