#pragma once

#include "CoreMinimal.h"

class AActor;
class UMaterialInterface;
class UPointLightComponent;
class UProceduralMeshComponent;

// Geometry is owned by the actor. The crown and the flames are the only
// meshes that move. All other props share one component and two sections.
class FCourtProps
{
public:
    void Build(AActor* Owner, UMaterialInterface* VertexMaterial, UMaterialInterface* GoldMaterial, UMaterialInterface* GlowMaterial);
    void Tick(float Seconds);
    void SetCrown(FVector Location, float Yaw);
    void SetQuality(int32 Quality);

private:
    struct FFlame
    {
        TWeakObjectPtr<UProceduralMeshComponent> Mesh;
        TWeakObjectPtr<UPointLightComponent> Light;
        float Phase;
        float Intensity;
        bool bKeyLight;
    };
    bool bCandleShadows = false;
    TArray<FFlame> Flames;
    TWeakObjectPtr<UProceduralMeshComponent> Crown;
    TWeakObjectPtr<UProceduralMeshComponent> TableProps;
};
