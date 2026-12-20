#include "CourtHUD.h"
#include "CourtTable.h"
#include "GameFramework/GameUserSettings.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "HAL/PlatformTime.h"
#include "Misc/CommandLine.h"
#include "Misc/ConfigCacheIni.h"
#include "UnrealClient.h"

void ACourtHUD::LoadDisplay()
{
    UGameUserSettings* Settings=GEngine->GetGameUserSettings();
    Desktop=Settings->GetDesktopResolution();
    if(Desktop.X<1 || Desktop.Y<1)Desktop=FIntPoint(1920,1080);
    const TCHAR* Args=FCommandLine::Get();
    int32 Value=0;
    FString SizeArg;
    const bool Override=FParse::Param(Args,TEXT("RenderOffscreen")) || FParse::Param(Args,TEXT("ForceRes")) ||
        FParse::Param(Args,TEXT("windowed")) || FParse::Param(Args,TEXT("fullscreen")) ||
        FParse::Value(Args,TEXT("ResX="),Value) || FParse::Value(Args,TEXT("ResY="),Value) ||
        FParse::Value(Args,TEXT("Res="),SizeArg);

    // The old launcher always injected 1440×810. Only an explicitly confirmed
    // in-game choice takes precedence over the current desktop on first run.
    Display.Size=Desktop;
    const bool Saved=GConfig->GetInt(TEXT("Court"),TEXT("DisplayQuality"),Display.Quality,GGameUserSettingsIni);
    Display.Quality=Saved ? FMath::Clamp(Display.Quality,0,2) : 2;
    const bool NativeUltra=FParse::Param(Args,TEXT("CourtUltra"));
    if(NativeUltra)Display.Quality=2;
    const bool RayTest=FParse::Param(Args,TEXT("CourtRTX"));
    GConfig->GetBool(TEXT("Court"),TEXT("DisplayRayShadows"),Display.RayShadows,GGameUserSettingsIni);
    Display.RayShadows|=RayTest;
    if(Override)
    {
        // A one-off command line (including headless diagnostics) owns the
        // viewport. Leave both its size and the saved video mode untouched.
        FViewport* Viewport=GEngine->GameViewport ? GEngine->GameViewport->Viewport : nullptr;
        if(Viewport && Viewport->GetSizeXY().GetMin()>0)
        {
            Display.Fullscreen=Viewport->GetWindowMode()!=EWindowMode::Windowed;
            Display.Size=Viewport->GetSizeXY();
        }
    }
    else if(Saved && !NativeUltra)
    {
        bool Native=true;
        GConfig->GetBool(TEXT("Court"),TEXT("DisplayNative"),Native,GGameUserSettingsIni);
        GConfig->GetBool(TEXT("Court"),TEXT("DisplayFullscreen"),Display.Fullscreen,GGameUserSettingsIni);
        if(!Native)
        {
            FIntPoint Previous=FIntPoint::ZeroValue;
            GConfig->GetInt(TEXT("Court"),TEXT("DisplayX"),Previous.X,GGameUserSettingsIni);
            GConfig->GetInt(TEXT("Court"),TEXT("DisplayY"),Previous.Y,GGameUserSettingsIni);
            const auto Sizes=AvailableSizes(Display.Fullscreen);
            Display.Size=Sizes.Contains(Previous)?Previous:Sizes.Last();
        }
    }
    ApplyDisplay(Display,!Override);
    Display.RayShadows=Table->RayShadows();
    if(!Override && !AutoTest && !Saved && !RayTest && !NativeUltra && !FParse::Param(Args,TEXT("CourtBenchmark")))ConfirmDisplay();
}

TArray<FIntPoint> ACourtHUD::AvailableSizes(bool Fullscreen) const
{
    TArray<FIntPoint> Sizes;
    // Fullscreen always keeps the compositor's aspect ratio. A decorated
    // window needs some room for its title bar and the desktop panel.
    for(int32 Ht : {720,900,1080,1440,2160})
    {
        const int32 Width=Fullscreen?FMath::RoundToInt(float(Ht)*Desktop.X/Desktop.Y):Ht*16/9;
        if(Width<=Desktop.X && Ht<=Desktop.Y && (Fullscreen || Ht+90<=Desktop.Y))
            Sizes.Emplace(Width,Ht);
    }
    if(Fullscreen)Sizes.AddUnique(Desktop);
    if(Sizes.IsEmpty())Sizes.Emplace(Desktop.X*4/5,Desktop.Y*4/5);
    return Sizes;
}

void ACourtHUD::ApplyDisplay(const FDisplayChoice& Choice,bool Resize)
{
    UGameUserSettings* Settings=GEngine->GetGameUserSettings();
    const bool Offscreen=FParse::Param(FCommandLine::Get(),TEXT("RenderOffscreen"));
    if(Resize && !Offscreen)
    {
        // UE on Linux uses SDL desktop fullscreen. Keep the UI at desktop
        // resolution and scale only the 3D pass. Never change the monitor mode.
        Settings->SetFullscreenMode(Choice.Fullscreen?EWindowMode::WindowedFullscreen:EWindowMode::Windowed);
        Settings->SetScreenResolution(Choice.Fullscreen?Desktop:Choice.Size);
        Settings->ApplyResolutionSettings(false);
    }
    static constexpr int32 Profiles[]={0,2,3};
    Settings->SetOverallScalabilityLevel(Profiles[Choice.Quality]);
    Settings->SetDynamicResolutionEnabled(false);
    Settings->SetResolutionScaleValueEx(Resize && !Offscreen && Choice.Fullscreen ? 100.f*Choice.Size.Y/Desktop.Y : 100.f);
    Settings->SetFrameRateLimit(60.f);
    Settings->ApplyNonResolutionSettings();
    Table->SetQuality(Choice.Quality);
    Table->SetRayShadows(Choice.RayShadows && Table->RayTracingAvailable());
    UE_LOG(LogTemp,Display,TEXT("COURT_VIDEO desktop=%dx%d choice=%dx%d fullscreen=%d profile=%d commandline=%d"),
        Desktop.X,Desktop.Y,Choice.Size.X,Choice.Size.Y,int32(Choice.Fullscreen),Choice.Quality,int32(!Resize));
}

void ACourtHUD::ConfirmDisplay()
{
    if(AutoTest || FParse::Param(FCommandLine::Get(),TEXT("CourtBenchmark")))return;
    UGameUserSettings* Settings=GEngine->GetGameUserSettings();
    Settings->ConfirmVideoMode();
    Settings->SaveSettings();
    GConfig->SetInt(TEXT("Court"),TEXT("DisplayQuality"),Display.Quality,GGameUserSettingsIni);
    if(Table->RayTracingAvailable())
        GConfig->SetBool(TEXT("Court"),TEXT("DisplayRayShadows"),Table->RayShadows(),GGameUserSettingsIni);
    GConfig->SetBool(TEXT("Court"),TEXT("DisplayFullscreen"),Display.Fullscreen,GGameUserSettingsIni);
    GConfig->SetBool(TEXT("Court"),TEXT("DisplayNative"),Display.Fullscreen && Display.Size==Desktop,GGameUserSettingsIni);
    GConfig->SetInt(TEXT("Court"),TEXT("DisplayX"),Display.Size.X,GGameUserSettingsIni);
    GConfig->SetInt(TEXT("Court"),TEXT("DisplayY"),Display.Size.Y,GGameUserSettingsIni);
    Save();
}

void ACourtHUD::OpenSettings()
{
    Draft=Display;
    VideoTab=true;
    Modal=EPanel::Settings;
}

void ACourtHUD::UpdateDisplay()
{
    // Do not resize the render target from DrawHUD. Apply the queued click
    // here and use real time for recovery even at an extremely low frame rate.
    if(DisplayDeadline>0 && (FPlatformTime::Seconds()>=DisplayDeadline || Modal!=EPanel::Settings))
        DisplayAction=EDisplayAction::Restore;
    if(DisplayAction==EDisplayAction::None)return;

    if(DisplayAction==EDisplayAction::Preview && Modal==EPanel::Settings)
    {
        ApplyDisplay(Draft,true);
        Draft.RayShadows=Table->RayShadows();
        DisplayDeadline=FPlatformTime::Seconds()+15.;
    }
    else if(DisplayAction==EDisplayAction::Keep && DisplayDeadline>0)
    {
        Display=Draft;
        ConfirmDisplay();
        DisplayDeadline=0;
    }
    else if(DisplayAction==EDisplayAction::Restore)
    {
        Draft=Display;
        ApplyDisplay(Display,true);
        DisplayDeadline=0;
    }
    DisplayAction=EDisplayAction::None;
}
