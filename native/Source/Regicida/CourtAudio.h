#pragma once

#include "CoreMinimal.h"

class UAudioComponent;
class UWorld;

// Call Start / Stop from the owning actor's BeginPlay / EndPlay.
class FCourtAudio
{
public:
    void Start(UWorld* World);
    void Play(const FString& Id);
    void SetMusic(bool Enabled);
    void SetEffects(bool Enabled);
    void Stop();

private:
    using FClip = TSharedPtr<const TArray<uint8>, ESPMode::ThreadSafe>;
    TMap<FString, FClip> Clips;
    TWeakObjectPtr<UWorld> ActiveWorld;
    TWeakObjectPtr<UAudioComponent> Music;
    TArray<TWeakObjectPtr<UAudioComponent>> Effects;
    bool bMusic = true;
    bool bEffects = true;

    UAudioComponent* CreateVoice(const FString& Id, bool bLoop, float Pitch);
    void FadeEffects();
};
