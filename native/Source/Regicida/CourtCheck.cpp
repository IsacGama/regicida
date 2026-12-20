#include "CourtHUD.h"
#include "CourtTable.h"
#include "DataDrivenShaderPlatformInfo.h"
#include "DynamicRHI.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "SceneInterface.h"
#include "UnrealClient.h"
#include "Misc/Paths.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "HAL/IConsoleManager.h"
#include "HAL/PlatformMisc.h"
#include "HAL/PlatformTime.h"

using namespace Court;

namespace
{
    struct FCourtFrameTimes
    {
        TArray<double> Milliseconds;
        double Seconds = 0;
        int32 Captures = 0;

        void Add(double Duration, bool bAfterScreenshot)
        {
            Milliseconds.Add(Duration * 1000.0);
            Seconds += Duration;
            if (bAfterScreenshot) ++Captures;
        }

        void Report(FString& Text, const TCHAR* Label)
        {
            const int32 Count = Milliseconds.Num();
            if (!Count)
            {
                Text.Appendf(TEXT("%s frames=0\n"), Label);
                return;
            }
            Milliseconds.Sort();
            // Nearest rank. FPS is total frames / total time, not mean(1/dt).
            Text.Appendf(TEXT("%s frames=%d seconds=%.6f avg_fps=%.3f mean_ms=%.3f p50_ms=%.3f p95_ms=%.3f max_ms=%.3f captures=%d\n"),
                Label, Count, Seconds, Count / Seconds, Seconds * 1000.0 / Count,
                Milliseconds[(Count - 1) / 2], Milliseconds[(95 * Count + 99) / 100 - 1],
                Milliseconds.Last(), Captures);
        }
    };

    struct FCourtBenchmark
    {
        FCourtFrameTimes Menu, Game, MenuBeforeCapture, GameWithoutCaptureTick;
        FCourtFrameTimes* Previous = nullptr;
        FIntPoint FirstSize = FIntPoint::ZeroValue;
        FIntPoint LastSize = FIntPoint::ZeroValue;
        int32 Resizes = 0;
        double LastTime = 0;
        bool bCaptured = false;

        void Sample(APlayerController* Controller, bool bMenu, bool bGame)
        {
            // Attribute the interval to the scene drawn after the preceding
            // tick. Include busy animations, network waits and slow frames.
            const double Now = FPlatformTime::Seconds();
            if (Previous && Now > LastTime)
            {
                const double Duration = Now - LastTime;
                Previous->Add(Duration, bCaptured);
                if (Previous == &Menu && Menu.Captures == 0) MenuBeforeCapture.Add(Duration, false);
                if (Previous == &Game && !bCaptured) GameWithoutCaptureTick.Add(Duration, false);
            }
            LastTime = Now;
            bCaptured = false;
            Previous = nullptr;
            if (!bMenu && !bGame) return;

            FIntPoint Size;
            Controller->GetViewportSize(Size.X, Size.Y);
            if (Size.X <= 0 || Size.Y <= 0) return;
            if (FirstSize.X == 0) FirstSize = Size;
            else if (Size != LastSize) ++Resizes;
            LastSize = Size;
            Previous = bMenu ? &Menu : &Game;
        }

        void Save(bool bPeer, const ACourtTable* Table)
        {
            FString Report = FString::Printf(TEXT("viewport_width=%d viewport_height=%d last_width=%d last_height=%d resizes=%d\n"),
                FirstSize.X, FirstSize.Y, LastSize.X, LastSize.Y, Resizes);

            // Query the active scene, since the adapter's maximum capabilities
            // can differ from the shader platform chosen for this run.
            const UWorld* World = Table->GetWorld();
            const EShaderPlatform Platform = World && World->Scene ? World->Scene->GetShaderPlatform() : SP_NumPlatforms;
            const FString Shader = Platform < SP_NumPlatforms && FDataDrivenShaderPlatformInfo::IsValid(Platform)
                ? FDataDrivenShaderPlatformInfo::GetName(Platform).ToString() : FString(TEXT("unavailable"));
            Report.Appendf(TEXT("rhi=%s shader_platform=%s ray_tracing_available=%d ray_shadows_active=%d\n"),
                GDynamicRHI ? GDynamicRHI->GetName() : TEXT("unavailable"), *Shader,
                int32(Table->RayTracingAvailable()), int32(Table->RayShadows()));

            // This is the requested primary scale at completion. The renderer
            // can adjust actual dimensions for dynamic resolution, DPI or alignment.
            for (const TCHAR* Key : {TEXT("r.ScreenPercentage"), TEXT("r.SecondaryScreenPercentage.GameViewport"),
                TEXT("r.ShadowQuality"), TEXT("r.Shadow.MaxCSMResolution"), TEXT("r.Shadow.FilterMethod"),
                TEXT("r.VolumetricFog"), TEXT("r.ContactShadows"), TEXT("r.RayTracing.Geometry.ProceduralMeshes"),
                TEXT("r.DynamicRes.OperationMode"), TEXT("r.RayTracing"), TEXT("r.RayTracing.Shadows")})
            {
                const IConsoleVariable* Variable = IConsoleManager::Get().FindConsoleVariable(Key);
                const FString Value = Variable ? Variable->GetString() : FString(TEXT("unavailable"));
                Report.Appendf(TEXT("%s=%s\n"), Key, *Value);
            }
            const IConsoleVariable* Percentage = IConsoleManager::Get().FindConsoleVariable(TEXT("r.ScreenPercentage"));
            const float Scale = Percentage ? Percentage->GetFloat() / 100.f : 0.f;
            if (Scale > 0.f && FMath::IsFinite(Scale))
            {
                Report.Appendf(TEXT("nominal_primary_width=%.0f nominal_primary_height=%.0f\n"),
                    LastSize.X * double(Scale), LastSize.Y * double(Scale));
            }
            Report += TEXT("Graphics settings sampled at completion. Nominal primary size uses viewport x configured percentage only. ")
                      TEXT("Actual internal render dimensions may vary.\n");
            Report += TEXT("Measured monotonic HUD tick intervals. GPU and display presentation timings are unavailable. Percentiles use nearest rank.\n")
                      TEXT("Menu and game include stalls. Capture flag marks only the interval immediately after a screenshot request. ")
                      TEXT("Later screenshot or disk I/O stalls may affect every series.\n");
            Menu.Report(Report, TEXT("menu"));
            Game.Report(Report, TEXT("game"));
            MenuBeforeCapture.Report(Report, TEXT("menu_before_capture"));
            GameWithoutCaptureTick.Report(Report, TEXT("game_excluding_capture_ticks"));
            const FString Path = FPaths::ProjectSavedDir() / (bPeer ? TEXT("benchmark-peer.txt") : TEXT("benchmark.txt"));
            if (!FFileHelper::SaveStringToFile(Report, *Path))
                UE_LOG(LogTemp, Warning, TEXT("Could not write benchmark to %s"), *Path);
        }
    };
}

// Opt-in local end-to-end diagnostics. Project targets into screen space and
// feed the same hit test as the physical mouse. No alternate game logic.
void ACourtHUD::CheckRun()
{
    static int32 Step=0;
    static const bool Measure=FParse::Param(FCommandLine::Get(),TEXT("CourtBenchmark"));
    static const bool NoImages=Measure && FParse::Param(FCommandLine::Get(),TEXT("CourtNoCaptures"));
    static FCourtBenchmark Benchmark;
    if(Measure)
    {
        Benchmark.Sample(PlayerOwner,Elapsed>=2 && Page==EPage::Main,Page==EPage::Playing);
        if(!Step && Benchmark.Menu.Seconds<5.0)return;
    }
    if(Elapsed<2 || Elapsed-LastAction<.42 || Waiting || Admitting || Table->Busy() || TestClick.X>=0)return;
    const bool HostTest=FParse::Param(FCommandLine::Get(),TEXT("CourtHost"));
    FString Invite;
    bool PeerTest=FParse::Value(FCommandLine::Get(),TEXT("CourtJoin="),Invite);
    auto Capture=[PeerTest](FString Label){
        if(!PeerTest && !NoImages)
        {
            if(Measure)Benchmark.bCaptured=true;
            FScreenshotRequest::RequestScreenshot(FPaths::ProjectSavedDir()/TEXT("Screenshots")/(Label+TEXT(".png")),false,false);
        }
    };
    auto Tap=[this](int K)
    {
        FVector2D P;
        if(PlayerOwner->ProjectWorldLocationToScreen(Table->Position(K)+FVector(0,0,K==Selection?21:4),P))
            TestClick=(P-FVector2D(X0,Y0))/S;
        LastAction=Elapsed;
    };
    if(!Step){Capture(TEXT("menu"));Step++;LastAction=Elapsed;return;}
    if(FParse::Param(FCommandLine::Get(),TEXT("CourtVideoCheck")))
    {
        // Exercise the preview with real button clicks, and let it expire.
        // Diagnostics never confirm changes to the player's saved profile.
        static bool InitialRays=false, Changed=false;
        switch(Step)
        {
            case 1: InitialRays=Table->RayShadows(); TestClick={421,693}; break;
            case 2: Capture(TEXT("video"));break;
            case 3: TestClick=Display.Quality==2 ? FVector2D(925,497):FVector2D(1084,497);break;
            case 4: if(Table->RayTracingAvailable())TestClick={997,568};break;
            case 5: TestClick={984,767};break;
            case 6:
                Changed=DisplayDeadline>0 && Draft.Quality!=Display.Quality &&
                    (!Table->RayTracingAvailable() || InitialRays!=Table->RayShadows());
                Capture(TEXT("confirmar-video"));
                break;
            default:
                if(DisplayDeadline>0)return;
                const bool Restored=Table->RayShadows()==InitialRays && Draft.Quality==Display.Quality;
                FFileHelper::SaveStringToFile(FString::Printf(TEXT("preview=%d restored=%d rt_available=%d initial_rays=%d"),
                    int32(Changed),int32(Restored),int32(Table->RayTracingAvailable()),int32(InitialRays)),
                    *(FPaths::ProjectSavedDir()/TEXT("video-test.txt")));
                if(Measure)Benchmark.Save(PeerTest,Table);
                FPlatformMisc::RequestExit(false);
                break;
        }
        Step++;LastAction=Elapsed;return;
    }
    if(!Online)return;
    if(Step==1)
    {
        if(HostTest || PeerTest)
        {
            Nick=HostTest?TEXT("Anfitrião"):TEXT("Convidado");
            Code=Invite;
            Enter(false,PeerTest);
        }
        else {Bots=2;TestClick={310,450};}
        Step++;LastAction=Elapsed;return;
    }
    if(HostTest && Page==EPage::Lobby && Game.Players.Num()==2)
    {
        TestClick={495,659};LastAction=Elapsed;return;
    }
    if(Step==2 && Game.Expand()){Capture(TEXT("inicio"));Step++;LastAction=Elapsed;return;}
    if(Step==3 && Game.Count>=21){Capture(TEXT("expansao"));Step++;LastAction=Elapsed;return;}
    // Optional close-ups use the actual board and the normal game camera.
    // Wait for our turn so the state is stable, then restore the view before
    // projecting the next test click. No camera changes in interactive play.
    if(!PeerTest && FParse::Param(FCommandLine::Get(),TEXT("CourtDetails")))
    {
        static bool FrontDone=false,ReverseDone=false,Shot=false;
        const bool Front=Game.Expand() && Game.Count>=32 && !FrontDone;
        const bool Reverse=Game.Intrigue() && Int(Game.Data,TEXT("intrigueRound"))==3 && !ReverseDone;
        if(DetailView)
        {
            if(!Shot)
            {
                Capture(Game.Expand()?TEXT("expansao-detalhe"):TEXT("intriga-detalhe"));
                Shot=true;
            }
            else
            {
                if(Game.Expand())FrontDone=true;
                else ReverseDone=true;
                DetailView=Shot=false;
                Zoom=1;
            }
            LastAction=Elapsed;
            return;
        }
        if((Front || Reverse) && Game.MyTurn() && Selection<0)
        {
            DetailView=true;
            Zoom=Front?.255f:.41f;
            LastAction=Elapsed;
            return;
        }
    }
    if(Step==4 && Game.Intrigue()){Capture(TEXT("intriga"));Step++;LastAction=Elapsed;return;}
    if(Step==5 && Game.Intrigue() && Int(Game.Data,TEXT("intrigueRound"))==2 && !Night)
    {
        Night=true;Top=true;Table->SetNight(true);LastAction=Elapsed;return;
    }
    if(Step==5 && Game.Intrigue() && Night)
    {
        static bool Taken=false;
        if(!Taken){Taken=true;Capture(TEXT("noite"));LastAction=Elapsed;return;}
    }
    if(Game.Finished())
    {
        if(Step<8){Capture(TEXT("fim"));Step=8;LastAction=Elapsed;}
        else if(Elapsed-LastAction>2)
        {
            FString Out=FPaths::ProjectSavedDir()/(PeerTest?TEXT("court-peer.txt"):TEXT("court-host.txt"));
            FFileHelper::SaveStringToFile(FString::Printf(TEXT("FINISHED %d tiles, %d players, %d rounds, %d votes"),
                Game.Count,Game.Players.Num(),Int(Game.Data,TEXT("intrigueRound")),
                Arr(Obj(Game.Data,TEXT("assassinationResult")),TEXT("votes")).Num()),*Out);
            if(Measure)Benchmark.Save(PeerTest,Table);
            UE_LOG(LogTemp,Display,TEXT("REGICIDA_TEST_PASS"));
            FPlatformMisc::RequestExit(false);
        }
        return;
    }
    if(Modal==EPanel::Crowning)
    {
        if(Step<6){Capture(TEXT("coroacao"));Step=6;}
        else TestClick={800,767};
        LastAction=Elapsed;return;
    }
    if(Game.Phase==TEXT("ASSASSINATION") && !Game.Voted)
    {
        if(Step==6){Capture(TEXT("voto"));Step=7;LastAction=Elapsed;return;}
        TestClick=Target.IsEmpty()?FVector2D(1400,456):FVector2D(1400,739);
        LastAction=Elapsed;return;
    }
    if(!Game.MyTurn())return;
    if(Game.Expand() && Game.Legal.Num())
    {
        if(Selection<0)
        {
            for(int I=0;I<3;I++){int K=Pile+(Game.Count+I)%3;if(Game.Slots[K].Valid()){Tap(K);break;}}
        }
        else
        {
            static bool Shown=false;
            if(Game.Count>=10 && !Shown){Shown=true;Capture(TEXT("destinos"));LastAction=Elapsed;return;}
            Tap(Game.Legal[Game.Count%Game.Legal.Num()]);
        }
    }
    else if(Game.Intrigue())
    {
        if(Other>=0){Tap(Selection);return;}
        if(Selection<0)
        {
            for(int I=0;I<Pile;I++)if(Game.CanSwap(I)){Tap(I);return;}
        }
        else for(int D:{1,11,-1,-11})if(Adjacent(Selection,Selection+D) && Game.Free(Selection+D))
        {Tap(Selection+D);return;}
    }
}
