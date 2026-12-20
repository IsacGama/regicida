#include "CourtHUD.h"
#include "CourtTable.h"
#include "CourtNetwork.h"
#include "GameFramework/PlayerController.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/World.h"
#include "GenericPlatform/GenericPlatformApplicationMisc.h"
#include "HAL/PlatformApplicationMisc.h"
#include "Misc/ConfigCacheIni.h"
#include "Misc/CommandLine.h"
#include "UnrealClient.h"
#include "InputCoreTypes.h"

using namespace Court;

ACourtMode::ACourtMode()
{
    DefaultPawnClass=nullptr;
    HUDClass=ACourtHUD::StaticClass();
}
void ACourtHUD::BeginPlay()
{
    Super::BeginPlay();
    PlayerOwner->bShowMouseCursor=true;
    PlayerOwner->SetInputMode(FInputModeGameAndUI().SetHideCursorDuringCapture(false).SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock));
    DefaultServer=TEXT("http://127.0.0.1:3097");
    FParse::Value(FCommandLine::Get(),TEXT("ServerUrl="),DefaultServer);
    Server=DefaultServer;
    AutoTest=FParse::Param(FCommandLine::Get(),TEXT("CourtTest"));
    if(!AutoTest)
    {
        GConfig->GetString(TEXT("Court"),TEXT("Nick"),Nick,GGameUserSettingsIni);
        GConfig->GetBool(TEXT("Court"),TEXT("Music"),Music,GGameUserSettingsIni);
        GConfig->GetBool(TEXT("Court"),TEXT("Effects"),Effects,GGameUserSettingsIni);
        GConfig->GetBool(TEXT("Court"),TEXT("Top"),Top,GGameUserSettingsIni);
        GConfig->GetBool(TEXT("Court"),TEXT("Night"),Night,GGameUserSettingsIni);
        GConfig->GetBool(TEXT("Court"),TEXT("QuickMotion"),MutedMotion,GGameUserSettingsIni);
    }
    Table=GetWorld()->SpawnActor<ACourtTable>();
    Table->Build(PlayerOwner);
    LoadDisplay();
    if(GEngine)GEngine->SetMaxFPS(60.f);
    Table->SetNight(Night);
    Table->Sound=[this](const FString& Sound){Audio.Play(Sound);};
    Audio.SetMusic(Music);Audio.SetEffects(Effects); Audio.Start(GetWorld());
    Net=MakeShared<FCourtNetwork>();
    Net->OnEvent=[this](const FString& Type,FObject Data){Event(Type,Data);};
    Net->OnConnection=[this](bool Up){Online=Up;if(Up){Waiting=false;ErrorUntil=0;}};
    Net->OnProblem=[this](const FString& Msg){Error(Msg);};
    Net->OnRooms=[this](const FValues& NewRooms){Rooms=NewRooms;RoomStart=0;};
    Net->Connect(Server);
}
void ACourtHUD::Save()
{
    if(AutoTest)return;
    GConfig->SetString(TEXT("Court"),TEXT("Nick"),*Nick,GGameUserSettingsIni);
    GConfig->SetBool(TEXT("Court"),TEXT("Music"),Music,GGameUserSettingsIni);
    GConfig->SetBool(TEXT("Court"),TEXT("Effects"),Effects,GGameUserSettingsIni);
    GConfig->SetBool(TEXT("Court"),TEXT("Top"),Top,GGameUserSettingsIni);
    GConfig->SetBool(TEXT("Court"),TEXT("Night"),Night,GGameUserSettingsIni);
    GConfig->SetBool(TEXT("Court"),TEXT("QuickMotion"),MutedMotion,GGameUserSettingsIni);
    GConfig->Flush(false,GGameUserSettingsIni);
}
void ACourtHUD::EndPlay(const EEndPlayReason::Type Reason)
{
    if(Net){Net->Disconnect();Net.Reset();}
    Audio.Stop();
    Super::EndPlay(Reason);
}
void ACourtHUD::Error(const FString& What)
{
    ErrorText=What;ErrorUntil=Elapsed+4;Waiting=false;Admitting=false;
    if(AutoTest)UE_LOG(LogTemp,Warning,TEXT("COURT: %s"),*What);
}
void ACourtHUD::Event(const FString& Kind,FObject Data)
{
    if(Kind==TEXT("error"))
    {
        FString Key=Str(Data,TEXT("code"));
        if(Key==TEXT("RECONNECT_FAILED") || Key==TEXT("NO_ROOM"))Leave();
        Error(Str(Data,TEXT("message")));Quick=false;
    }
    if(Kind==TEXT("game_state"))
    {
        Pending.Add(Data);
        Admitting=false;
    }
}
void ACourtHUD::SetState(FState&& NewGame)
{
    if(NewGame.Phase.IsEmpty()) {Error(TEXT("O servidor enviou uma mesa incompatível."));return;}
    const bool Start=!Game.Playing();
    const bool Changed=Game.Phase!=NewGame.Phase;
    const bool Ring=!Game.MyTurn() && NewGame.MyTurn();
    const bool Moved=Start || Game.Count!=NewGame.Count || Game.Turn!=NewGame.Turn || Changed || Game.Me!=NewGame.Me;
    Game=MoveTemp(NewGame);
    Waiting=false;
    if(Moved)Selection=Other=Hover=-1;
    if(!Game.Playing())
    {
        Page=EPage::Lobby;
        if(Quick && Game.Host && Game.Players.Num()==1)
        {
            Quick=false;
            for(int I=0;I<Bots;I++) Send(TEXT("add_bot"));
            Send(TEXT("start_game"));
        }
        return;
    }
    Page=EPage::Playing;
    if(Moved) Table->Arrange(Game,Start && Game.Count==0,MutedMotion || Pending.Num()>3);
    if(Changed && Game.Phase==TEXT("ASSASSINATION"))
    {
        Audio.Play(TEXT("crown"));Modal=EPanel::Crowning;
    }
    else if(Changed && Game.Finished())
    {
        bool Won=false;
        for(auto& V:Arr(Obj(Game.Data,TEXT("assassinationResult")),TEXT("winnerIds")))Won|=V->AsString()==Game.Me;
        Audio.Play(Won?TEXT("victory"):TEXT("defeat"));Modal=EPanel::None;
    }
    else if(Ring && !Start)Audio.Play(TEXT("turn"));
    if(AutoTest)UE_LOG(LogTemp,Display,TEXT("COURT_STATE %s %d %d"),*Game.Phase,Game.Count,Int(Game.Data,TEXT("intrigueRound")));
}
void ACourtHUD::Send(const FString& Kind,FObject Data)
{
    if(!Data)Data=MakeShared<FJsonObject>();
    Data->SetStringField(TEXT("roomId"),Game.Room);
    Net->Emit(Kind,Data);
}
void ACourtHUD::Enter(bool Fast,bool Join)
{
    if(Admitting)return;
    if(Fast && Server!=DefaultServer){Server=DefaultServer;Net->Connect(Server);}
    Nick.TrimStartAndEndInline();
    if(Nick.IsEmpty())Nick=TEXT("Viajante");
    if(Join && Code.IsEmpty()){Error(TEXT("Informe o código da mesa."));return;}
    Save();
    Quick=Fast;Admitting=true;LastAction=Elapsed;
    auto Data=MakeShared<FJsonObject>();
    Data->SetStringField(TEXT("displayName"),Nick);
    if(!Fast)Data->SetStringField(TEXT("password"),Password.TrimStartAndEnd());
    if(Join)Data->SetStringField(TEXT("roomId"),Code.ToUpper().TrimStartAndEnd());
    else
    {
        Data->SetStringField(TEXT("objective"),ObjectiveId(Objective));
        Data->SetBoolField(TEXT("isPublic"),!Fast && Public);
        Data->SetStringField(TEXT("roomName"),TEXT("Mesa de ")+Nick);
    }
    Net->Emit(Join?TEXT("join_room"):TEXT("create_room"),Data);
}
void ACourtHUD::Leave()
{
    Net->Leave();Game=FState();Pending.Reset();
    Page=EPage::Main;Modal=EPanel::None;Quick=Waiting=Admitting=Hidden=Peek=false;
    Selection=Other=Hover=-1;EditField.Reset();Target.Reset();Password.Reset();
    Table->ShowMenu();
}
void ACourtHUD::Choose(int32 I)
{
    auto P=MakeShared<FJsonObject>();P->SetStringField(TEXT("objective"),ObjectiveId(I)); Send(TEXT("change_objective"),P);
}
void ACourtHUD::Select(int32 K)
{
    if(!Online || Waiting || Table->Busy() || !Game.MyTurn() || K<0 || K>=Pile+3)return;
    auto P=MakeShared<FJsonObject>();
    if(Game.Expand())
    {
        if(K>=Pile && Game.Slots[K].Valid())
        {
            Selection=Selection==K?-1:K;Audio.Play(TEXT("select"));return;
        }
        if(Selection<Pile || !Game.Legal.Contains(K))return;
        P->SetNumberField(TEXT("pileIndex"),Selection-Pile);
        P->SetNumberField(TEXT("boardRow"),K/11);P->SetNumberField(TEXT("boardCol"),K%11);
        Send(TEXT("play_expansion"),P);
    }
    else if(Game.Intrigue())
    {
        if(!Game.CanSwap(K))return;
        if(Selection<0 || (!Adjacent(Selection,K) && Selection!=K)) {Selection=K;Other=-1;Audio.Play(TEXT("select"));return;}
        if(Other<0)
        {
            if(K==Selection)Selection=-1;
            else Other=K;
            Audio.Play(TEXT("select"));return;
        }
        if(K!=Selection && K!=Other){Other=K;return;}
        // Choose the physical tile to darken. The server expects its destination.
        auto Pos=[](int32 I){return FValues{MakeShared<FJsonValueNumber>(I/11),MakeShared<FJsonValueNumber>(I%11)};};
        auto Act=MakeShared<FJsonObject>();
        Act->SetArrayField(TEXT("posA"),Pos(Selection));
        Act->SetArrayField(TEXT("posB"),Pos(Other));
        Act->SetArrayField(TEXT("flipPos"),Pos(K==Selection?Other:Selection));
        P->SetObjectField(TEXT("action"),Act);
        Send(TEXT("play_intrigue"),P);
    }
    else return;
    Selection=Other=-1;Waiting=true;LastAction=Elapsed;
}
void ACourtHUD::Vote()
{
    if(!Online|| Waiting || Target.IsEmpty() || Game.Voted)return;
    auto P=MakeShared<FJsonObject>();P->SetStringField(TEXT("targetPlayerId"),Target);
    Send(TEXT("vote_assassination"),P);Waiting=true;LastAction=Elapsed;
}
void ACourtHUD::Tick(float DT)
{
    Super::Tick(DT);
    if(!Net||!Table)return;
    Elapsed+=DT;
    UpdateDisplay();
    Net->Tick(DT);
    if(!Pending.IsEmpty() && !Table->Busy())
    {
        auto Data=Pending[0];Pending.RemoveAt(0);
        SetState(FState(Data));
    }
    if((Waiting||Admitting) && Elapsed-LastAction>10)
    {
        if(Admitting)Net->Leave();
        Error(TEXT("Sem resposta. Confira o endereço do servidor."));
    }
    Table->Animate(DT,W/H,Top,Zoom,Selection,Hover);
    if(AutoTest)CheckRun();
}

void ACourtHUD::Input()
{
    auto Key=[this](FKey K){return PlayerOwner->WasInputKeyJustPressed(K);};
    if(DisplayDeadline>0)
    {
        if(Key(EKeys::Escape)||Key(EKeys::RightMouseButton))DisplayAction=EDisplayAction::Restore;
        else if(Key(EKeys::Enter))DisplayAction=EDisplayAction::Keep;
        return;
    }
    if(Key(EKeys::Escape)||Key(EKeys::RightMouseButton))
    {
        if(!EditField.IsEmpty())EditField.Reset();
        else if(Modal!=EPanel::None) {Modal=EPanel::None;Save();}
        else if(Selection>=0)Selection=Other=-1;
        else if(Page==EPage::Lobby || Page==EPage::Playing)Modal=EPanel::Leave;
        else if(Page!=EPage::Main)Leave();
        else OpenSettings();
        return;
    }
    if(Modal!=EPanel::None)return;
    if(Page==EPage::Playing)
    {
        if(Key(EKeys::C))Top=!Top;
        if(Key(EKeys::H))Hidden=!Hidden;
        if(Key(EKeys::MouseScrollUp))Zoom=FMath::Max(.985f,Zoom-.035f);
        if(Key(EKeys::MouseScrollDown))Zoom=FMath::Min(1.24f,Zoom+.04f);
        if(Key(EKeys::One))Select(Pile);
        if(Key(EKeys::Two))Select(Pile+1);
        if(Key(EKeys::Three))Select(Pile+2);
        return;
    }
    if(Key(EKeys::Enter)){EditField.Reset();return;}
    if(EditField.IsEmpty())return;
    FString& V=EditField==TEXT("nick")?Nick:EditField==TEXT("code")?Code:EditField==TEXT("pass")?Password:Server;
    bool Ctrl=PlayerOwner->IsInputKeyDown(EKeys::LeftControl)||PlayerOwner->IsInputKeyDown(EKeys::RightControl);
    bool Shift=PlayerOwner->IsInputKeyDown(EKeys::LeftShift)||PlayerOwner->IsInputKeyDown(EKeys::RightShift);
    if(Ctrl && Key(EKeys::A))V.Reset();
    else if(Ctrl && Key(EKeys::V))FPlatformApplicationMisc::ClipboardPaste(V);
    else if(Key(EKeys::BackSpace) && V.Len())V.LeftChopInline(1);
    else if(!Ctrl)
    {
        for(TCHAR L='A';L<='Z';L++) if(Key(FKey(FName(*FString::Chr(L))))) V.AppendChar(Shift?L:FChar::ToLower(L));
        static const FKey Digits[]={EKeys::Zero,EKeys::One,EKeys::Two,EKeys::Three,EKeys::Four,EKeys::Five,EKeys::Six,EKeys::Seven,EKeys::Eight,EKeys::Nine};
        for(int I=0;I<10;I++) if(Key(Digits[I]))V.AppendChar(TCHAR('0'+I));
        if(Key(EKeys::Period))V+=TEXT(".");
        if(Key(EKeys::Slash))V+=TEXT("/");
        if(Key(EKeys::Hyphen))V+=Shift?TEXT("_"):TEXT("-");
        if(Key(EKeys::Semicolon))V+=Shift?TEXT(":"):TEXT(";");
        if(Key(EKeys::SpaceBar))V+=TEXT(" ");
    }
    V.ReplaceInline(TEXT("\n"),TEXT(""));V.ReplaceInline(TEXT("\r"),TEXT(""));
    V.LeftInline(EditField==TEXT("server")?160:EditField==TEXT("code")?20:EditField==TEXT("pass")?48:20);
    if(EditField==TEXT("code"))V=V.ToUpper();
}
