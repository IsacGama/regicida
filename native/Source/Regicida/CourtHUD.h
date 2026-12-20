#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "CourtAudio.h"
#include "Fonts/SlateFontInfo.h"
#include "CourtState.h"
#include "CourtHUD.generated.h"

class FCourtNetwork;
class ACourtTable;

UCLASS()
class ACourtMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    ACourtMode();
};

UCLASS()
class ACourtHUD : public AHUD
{
    GENERATED_BODY()
public:
    virtual void BeginPlay() override;
    virtual void DrawHUD() override;
    virtual void Tick(float DT) override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;
private:
    UPROPERTY() TObjectPtr<ACourtTable> Table;
    FCourtAudio Audio;
    TSharedPtr<FCourtNetwork> Net;
    Court::FState Game;
    TArray<Court::FObject> Pending;
    Court::FValues Rooms;
    enum class EPage : uint8 {Main, Create, Join, Lobby, Playing};
    EPage Page=EPage::Main;
    enum class EPanel : uint8 {None, Rules, Settings, Leave, Crowning};
    EPanel Modal=EPanel::None;
    FString Nick=TEXT("Viajante"),Server,DefaultServer,Password,Code,EditField,Target,ErrorText;
    int32 Selection=-1, Other=-1, Hover=-1, Bots=2, Objective=0, RoomStart=0;
    bool Quick=false, Public=false, Music=true, Effects=true, Top=false, Night=false;
    bool Click=false, Consume=false, MutedMotion=false, Hidden=false, Admitting=false;
    bool Online=false, Waiting=false, AutoTest=false, Peek=false, DetailView=false;
    float S=1,X0=0,Y0=0,W=1600,H=900,MX=0,MY=0,Zoom=1,Elapsed=0,ErrorUntil=0,LastAction=0;
    TMap<FString, FSlateFontInfo> Fonts;

    struct FDisplayChoice
    {
        FIntPoint Size=FIntPoint::ZeroValue;
        int32 Quality=2;
        bool Fullscreen=true;
        bool RayShadows=false;
    };
    FDisplayChoice Display, Draft;
    FIntPoint Desktop=FIntPoint::ZeroValue;
    enum class EDisplayAction : uint8 {None, Preview, Keep, Restore};
    EDisplayAction DisplayAction=EDisplayAction::None;
    double DisplayDeadline=0;
    bool VideoTab=true;
    void LoadDisplay();
    void ApplyDisplay(const FDisplayChoice& Choice, bool Resize);
    void ConfirmDisplay();
    void UpdateDisplay();
    void OpenSettings();
    void SettingsView();
    TArray<FIntPoint> AvailableSizes(bool Fullscreen) const;

    void Event(const FString& Kind,Court::FObject Data);
    void SetState(Court::FState&& NewGame);
    void Error(const FString& What);
    void Enter(bool Fast, bool Join);
    void Leave();
    void Save();
    void Input();
    void Select(int32 K);
    void Vote();
    void Send(const FString& Kind,Court::FObject Data = nullptr);
    void Choose(int32 ObjectiveIndex);
    FVector2D TestClick = FVector2D(-1,-1);
    void CheckRun();
    void Text(const FString& Msg,float X,float Y,float Size,FLinearColor Tint,float Max=0,int Align=0,int Font=0);
    void Box(float X,float Y,float Width,float Height,FLinearColor Hue);
    void Line(float X,float Y,float X2,float Y2,FLinearColor Hue,float Thickness=1);
    void Ribbon(float X,float Y,float Width);
    void Panel(float X,float Y,float Width,float Height);
    bool Over(float X,float Y,float Width,float Height) const;
    bool Button(const FString& Label,float X,float Y,float Width,float Height,int Style=0,bool Enabled=true);
    void Field(const FString& Key,const FString& Label,const FString& Value,float X,float Y,float Width);
    void Crest(int32 HouseId,float X,float Y,float Size);
    void MainMenu();
    void RoomMenu();
    void Lobby();
    void PlayView();
    void EndView();
    void ModalView();
    void DrawBoard();
    void ObjectiveView(int32 Obj,float X,float Y);
    void StatusBar();
};
