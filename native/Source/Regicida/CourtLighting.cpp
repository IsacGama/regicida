#include "CourtTable.h"
#include "Camera/CameraActor.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/SpotLightComponent.h"
#include "Engine/TextureCube.h"
#include "HAL/IConsoleManager.h"
#include "RenderUtils.h"
#include "RHI.h"

namespace
{
void QualitySetting(const TCHAR* Name,int32 Value)
{
    if(auto* Var=IConsoleManager::Get().FindConsoleVariable(Name))
        Var->Set(Value,ECVF_SetByCode);
}
}

bool ACourtTable::RayTracingAvailable() const
{
#if RHI_RAYTRACING
    return IsRayTracingEnabled() && GRHISupportsRayTracing &&
        (GRHISupportsRayTracingShaders || GRHISupportsInlineRayTracing);
#else
    return false;
#endif
}

bool ACourtTable::RayShadows() const
{
    const auto* Mode=IConsoleManager::Get().FindConsoleVariable(TEXT("r.RayTracing.Shadows"));
    return Sun && RayTracingAvailable() && Mode && Mode->GetInt()>0
        && Sun->CastRaytracedShadow!=ECastRayTracedShadow::Disabled;
}

void ACourtTable::SetRayShadows(bool Enabled)
{
    const bool UseRays=Enabled && RayTracingAvailable();
    QualitySetting(TEXT("r.RayTracing.Shadows"),UseRays?1:0);
    // Only trace the principal light. The local candle and window lights keep
    // shadow maps for the fog injection pass, even with hardware shadows on.
    Sun->SetCastRaytracedShadows(UseRays?ECastRayTracedShadow::Enabled:ECastRayTracedShadow::Disabled);
}

void ACourtTable::CreateLighting()
{
    using C=FLinearColor;
    Sky=NewObject<USkyLightComponent>(this);
    Sky->SetMobility(EComponentMobility::Movable);
    Sky->SourceType=SLS_SpecifiedCubemap;
    Sky->CubemapResolution=256;
    Sky->bLowerHemisphereIsBlack=false;
    Sky->SetCubemap(LoadObject<UTextureCube>(nullptr,TEXT("/Game/Court/hall.hall")));
    Sky->SetVolumetricScatteringIntensity(.16f);
    Sky->RegisterComponent();

    // A large, warm key casts the silhouette of the crown across the map.
    Sun=NewObject<UDirectionalLightComponent>(this);
    Sun->SetMobility(EComponentMobility::Movable);
    Sun->SetWorldRotation(FRotator(-43,-134,0));
    Sun->SetCastShadows(true);
    Sun->SetCastVolumetricShadow(true);
    Sun->SetAtmosphereSunLight(false);
    Sun->SetVolumetricScatteringIntensity(.38f);
    Sun->SetLightSourceAngle(4.3f);
    Sun->SetLightSourceSoftAngle(1.4f);
    Sun->SetShadowBias(.27f);
    Sun->SetShadowSlopeBias(.34f);
    Sun->SetDynamicShadowDistanceMovableLight(2830.f);
    Sun->SetCascadeDistributionExponent(1.15f);
    Sun->SetCascadeTransitionFraction(.16f);
    Sun->ContactShadowLengthInWS=true;
    Sun->ContactShadowLength=12.f;
    Sun->RegisterComponent();

    Bounce=NewObject<UDirectionalLightComponent>(this);
    Bounce->SetMobility(EComponentMobility::Movable);
    Bounce->SetWorldRotation(FRotator(-38,42,0));
    Bounce->SetLightColor(C(.53f,.72f,1.f));
    Bounce->SetCastShadows(false);
    Bounce->SetAtmosphereSunLight(false);
    Bounce->SetVolumetricScatteringIntensity(0.f);
    Bounce->SetSpecularScale(.33f);
    Bounce->RegisterComponent();

    Haze=NewObject<UExponentialHeightFogComponent>(this);
    Haze->SetMobility(EComponentMobility::Movable);
    Haze->SetFogHeightFalloff(.32f);
    Haze->SetFogInscatteringColor(C(.025f,.035f,.05f));
    Haze->SetFogMaxOpacity(.12f);
    Haze->SetVolumetricFogDistance(2740.f);
    Haze->SetVolumetricFogStartDistance(110.f);
    Haze->SetVolumetricFogNearFadeInDistance(110.f);
    Haze->SetVolumetricFogScatteringDistribution(.34f);
    Haze->SetVolumetricFogExtinctionScale(1.35f);
    Haze->SetVolumetricFogAlbedo(FColor(238,236,228));
    Haze->RegisterComponent();

    // Three slightly diverging shafts through the high windows. The cones
    // intersect the actual volumetric grid and are occluded by the board.
    for(int32 I=0; I<3; ++I)
    {
        const FVector Target(-94.0+I*75,10.0+I*158,0.);
        const FVector Origin=Target+FVector(522.0,-436.0+I*15,738.);
        auto* Light=NewObject<USpotLightComponent>(this);
        Light->SetMobility(EComponentMobility::Movable);
        Light->SetWorldLocationAndRotation(Origin,(Target-Origin).Rotation());
        Light->SetUseInverseSquaredFalloff(false);
        Light->SetLightFalloffExponent(1.75f);
        Light->SetAttenuationRadius(1610.f);
        Light->SetInnerConeAngle(I==1?2.8f:1.25f);
        Light->SetOuterConeAngle(I==1?6.7f:4.2f);
        Light->SetSourceRadius(12.f);
        Light->SetSpecularScale(.55f);
        Light->SetCastRaytracedShadows(ECastRayTracedShadow::Disabled);
        Light->SetCastShadows(I==1);
        Light->SetCastVolumetricShadow(I==1);
        Light->ShadowResolutionScale=.5f;
        Light->RegisterComponent();
        Windows.Add(Light);
    }

    auto& FX=Eye->GetCameraComponent()->PostProcessSettings;
    FX.bOverride_VignetteIntensity=true;
    FX.bOverride_BloomIntensity=true;
    FX.bOverride_BloomThreshold=true; FX.BloomThreshold=1.12f;
    FX.bOverride_AmbientOcclusionRadius=true; FX.AmbientOcclusionRadius=22.f;
    FX.bOverride_AmbientOcclusionRadiusInWS=true; FX.AmbientOcclusionRadiusInWS=true;
    FX.bOverride_AmbientOcclusionIntensity=true; FX.AmbientOcclusionIntensity=1.14f;
    FX.bOverride_AmbientOcclusionPower=true; FX.AmbientOcclusionPower=1.65f;
    FX.bOverride_AmbientOcclusionQuality=true;
    FX.bOverride_ScreenSpaceReflectionIntensity=true;
    FX.bOverride_ScreenSpaceReflectionQuality=true; FX.ScreenSpaceReflectionQuality=65.f;
    FX.bOverride_ScreenSpaceReflectionMaxRoughness=true; FX.ScreenSpaceReflectionMaxRoughness=.45f;
    FX.bOverride_DepthOfFieldFocalDistance=true;
    FX.bOverride_DepthOfFieldFstop=true; FX.DepthOfFieldFstop=1.65f;
    FX.bOverride_DepthOfFieldSensorWidth=true; FX.DepthOfFieldSensorWidth=64.f;
    FX.bOverride_DepthOfFieldBladeCount=true; FX.DepthOfFieldBladeCount=8;
    FX.bOverride_ColorContrast=true; FX.ColorContrast=FVector4(1.f,1.f,1.f,1.055f);
    FX.bOverride_ColorSaturation=true; FX.ColorSaturation=FVector4(1.f,1.f,1.f,1.04f);
    RefreshLighting();
}

void ACourtTable::RefreshLighting()
{
    if(!Sun)return;
    using C=FLinearColor;
    const bool Night=NightLighting;
    Sun->SetLightColor(Night?C(.53f,.73f,1.f):C(1.f,.826f,.62f));
    Sun->SetIntensity(Night?2.95f:3.27f);
    Bounce->SetIntensity(Night?.63f:.91f);
    Sky->SetIntensity(Night?.48f:.62f);
    Haze->SetVolumetricFog(Detail>0);
    Haze->SetFogDensity(Detail==0?0.f:(Menu?.089f:.035f));
    for(int32 I=0;I<Windows.Num();++I)
    {
        auto* Window=Windows[I].Get();
        Window->SetVisibility(Detail>0);
        Window->SetLightColor(Night?C(.33f,.64f,1.f):C(1.f,.76f,.45f));
        // Keep the paper readable. Increase the energy scattered in the
        // shafts independently of the direct illumination on the table.
        Window->SetIntensity((I==1?1.32f:1.05f)*(Menu?1.f:.5f));
        Window->SetVolumetricScatteringIntensity(Menu?86.f:33.f);
        Window->SetCastShadows(Detail==2 && I==1);
    }
    auto& FX=Eye->GetCameraComponent()->PostProcessSettings;
    FX.VignetteIntensity=Menu?.53f:.385f;
    FX.BloomIntensity=Menu?.35f:.23f;
    FX.AmbientOcclusionQuality=Detail==2?76.f:50.f;
    FX.ScreenSpaceReflectionIntensity=Detail==2?58.f:0.f;
}

void ACourtTable::LensFocus(float Distance)
{
    // Let the back of the table fall out of focus only on the title screen.
    auto& FX=Eye->GetCameraComponent()->PostProcessSettings;
    FX.DepthOfFieldFocalDistance=(Menu && Detail==2)?Distance-7.f:0.f;
}

void ACourtTable::SetQuality(int32 Quality)
{
    Detail=FMath::Clamp(Quality,0,2);
    const bool Ultra=Detail==2;
    Props.SetQuality(Detail);
    Sun->SetDynamicShadowCascades(Ultra?4:(Detail?3:2));
    QualitySetting(TEXT("r.ShadowQuality"),Ultra?5:(Detail?4:3));
    QualitySetting(TEXT("r.Shadow.CSM.MaxCascades"),Ultra?4:(Detail?3:2));
    QualitySetting(TEXT("r.Shadow.MaxCSMResolution"),Ultra?4096:(Detail?2048:1024));
    QualitySetting(TEXT("r.Shadow.FilterMethod"),Ultra?1:0);
    QualitySetting(TEXT("r.ContactShadows"),Detail>0?1:0);
    QualitySetting(TEXT("r.VolumetricFog"),Detail>0?1:0);
    QualitySetting(TEXT("r.VolumetricFog.GridPixelSize"),Ultra?12:20);
    QualitySetting(TEXT("r.VolumetricFog.GridSizeZ"),Ultra?80:48);
    QualitySetting(TEXT("r.SSR.Quality"),Ultra?2:0);
    RefreshLighting();
}
