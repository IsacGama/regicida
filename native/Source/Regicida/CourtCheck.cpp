#include "CourtHUD.h"
#include "CourtTable.h"
#include "GameFramework/PlayerController.h"
#include "UnrealClient.h"
#include "Misc/Paths.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "HAL/PlatformMisc.h"

using namespace Court;

// Opt-in local end-to-end diagnostics. Project targets into screen space and
// feed the same hit test as the physical mouse. No alternate game logic.
void ACourtHUD::CheckRun()
{
    if(Elapsed<2 || Elapsed-LastAction<.42 || Waiting || Admitting || Table->Busy() || TestClick.X>=0)return;
    const bool HostTest=FParse::Param(FCommandLine::Get(),TEXT("CourtHost"));
    FString Invite;
    bool PeerTest=FParse::Value(FCommandLine::Get(),TEXT("CourtJoin="),Invite);
    auto Capture=[PeerTest](FString Label){
        if(!PeerTest)
            FScreenshotRequest::RequestScreenshot(FPaths::ProjectSavedDir()/TEXT("Screenshots")/(Label+TEXT(".png")),false,false);
    };
    auto Tap=[this](int K)
    {
        FVector2D P;
        if(PlayerOwner->ProjectWorldLocationToScreen(Table->Position(K)+FVector(0,0,K==Selection?21:4),P))
            TestClick=(P-FVector2D(X0,Y0))/S;
        LastAction=Elapsed;
    };
    static int32 Step=0;
    if(!Step){Capture(TEXT("menu"));Step++;LastAction=Elapsed;return;}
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
