#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "CourtProps.h"
#include "CourtState.h"
#include "CourtTable.generated.h"

class UProceduralMeshComponent;
class ACameraActor;
class UMaterialInstanceDynamic;

UCLASS()
class ACourtTable : public AActor
{
    GENERATED_BODY()
public:
    ACourtTable();
    void Build(APlayerController* PC);
    void Arrange(const Court::FState& State, bool Intro, bool Instant);
    void ShowMenu();
    void SetNight(bool Night);
    void Animate(float Delta, float Ratio, bool Top, float Zoom, int32 Selected, int32 Hover);
    FVector Position(int32 Key) const;
    FVector PileLabel(int Index) const;
    bool Busy() const {return Time<Length;}
    bool IsMenu() const {return Menu;}
    UTexture2D* Shield(int Id) const;
    TFunction<void(FString)> Sound;
private:
    FCourtProps Props;
    UPROPERTY() TObjectPtr<ACameraActor> Eye;
    UPROPERTY() TArray<TObjectPtr<UTexture2D>> Crests;
    UPROPERTY() TArray<TObjectPtr<UMaterialInstanceDynamic>> Faces;
    UPROPERTY() TArray<TObjectPtr<UMaterialInstanceDynamic>> DarkFaces;
    UPROPERTY() TObjectPtr<UMaterialInstanceDynamic> AnonymousBack;
    UPROPERTY() TArray<TObjectPtr<UMaterialInterface>> Materials;
    UPROPERTY() TObjectPtr<UMaterialInstanceDynamic> Paper;
    UPROPERTY() TObjectPtr<UTexture2D> DayMap;
    UPROPERTY() TObjectPtr<UTexture2D> NightMap;
    struct FTile
    {
        UProceduralMeshComponent* Mesh = nullptr;
        FString Id;
        int32 Key=-1;
        FVector Start=FVector::ZeroVector, End=FVector::ZeroVector;
        float PrevRoll=0, Roll=0, Offset=0, Height=0, Raised=0;
        bool Jump=false, Flip=false;
    };
    FTile Pieces[36];
    FVector Targets[124]{};
    float Time=0, Length=0, Clock=0, Blend=0;
    bool Menu=true, Dealing=false, Scored=false, Hit=false, Swapping=false;
    void CreateFurniture();
    void CreateTile(FTile& T);
    void Paint(FTile& T, int32 Id, bool Dark);
};
