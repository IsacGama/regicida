#include "CourtAudio.h"

#include "Audio.h"
#include "Components/AudioComponent.h"
#include "Engine/World.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Sound/SoundWaveProcedural.h"

namespace CourtAudio
{
    constexpr int32 Rate = 44100;
    constexpr int32 SampleBytes = sizeof(int16);
    constexpr float MonoBytesPerSecond = Rate * SampleBytes;
}

void FCourtAudio::Start(UWorld* World)
{
    Stop();
    if (!World || !World->AllowAudioPlayback()) return;

    ActiveWorld = World;
    const FString Folder = FPaths::ProjectDir() / TEXT("assets/audio");
    for (const TCHAR* Name : {TEXT("court"), TEXT("select"), TEXT("move"), TEXT("drop"),
                              TEXT("flip"), TEXT("shuffle"), TEXT("turn"), TEXT("crown"),
                              TEXT("victory"), TEXT("defeat")})
    {
        const FString Id(Name);
        const FString Path = Folder / (Id + TEXT(".wav"));
        TArray<uint8> File;
        FWaveModInfo Info;
        const int32 Channels = Id == TEXT("court") ? 2 : 1;
        if (!FFileHelper::LoadFileToArray(File, *Path) ||
            !Info.ReadWaveInfo(File.GetData(), File.Num()) ||
            *Info.pFormatTag != FWaveModInfo::WAVE_INFO_FORMAT_PCM ||
            *Info.pBitsPerSample != 16 || *Info.pSamplesPerSec != CourtAudio::Rate ||
            *Info.pChannels != Channels || !Info.SampleDataSize ||
            Info.SampleDataSize % (Channels * CourtAudio::SampleBytes) != 0)
        {
            UE_LOG(LogTemp, Warning, TEXT("Regicida: missing or invalid PCM file %s"), *Path);
            continue;
        }
        auto PCM = MakeShared<TArray<uint8>, ESPMode::ThreadSafe>();
        PCM->Append(Info.SampleDataStart, static_cast<int32>(Info.SampleDataSize));
        Clips.Add(Id, FClip(PCM));
    }
    SetMusic(bMusic);
}

UAudioComponent* FCourtAudio::CreateVoice(const FString& Id, bool bLoop, float Pitch)
{
    const FClip PCM = Clips.FindRef(Id);
    if (!PCM || !ActiveWorld.IsValid()) return nullptr;

    USoundWaveProcedural* Wave = NewObject<USoundWaveProcedural>();
    Wave->SetSampleRate(CourtAudio::Rate);
    Wave->NumChannels = bLoop ? 2 : 1;
    Wave->Duration = PCM->Num() / (CourtAudio::MonoBytesPerSecond * Wave->NumChannels);
    Wave->bLooping = bLoop;
    if (bLoop)
    {
        // The audio renderer owns this cursor. Keep only a small window in its
        // FIFO and retain the PCM independently of the HUD during fade-out.
        Wave->OnSoundWaveProceduralUnderflow.BindLambda(
            [PCM, Offset = 0](USoundWaveProcedural* Stream, int32 Samples) mutable
            {
                int32 Remaining = FMath::Max(32768, Samples * CourtAudio::SampleBytes);
                while (Remaining > 0)
                {
                    const int32 Count = FMath::Min(Remaining, PCM->Num() - Offset);
                    Stream->QueueAudio(PCM->GetData() + Offset, Count);
                    Offset = (Offset + Count) % PCM->Num();
                    Remaining -= Count;
                }
            });
    }
    else
    {
        Wave->QueueAudio(PCM->GetData(), PCM->Num());
    }
    // The world owns the registered auto-destroying component, which in turn
    // references its wave. We only hold weak handles to stop active voices.
    return UGameplayStatics::CreateSound2D(ActiveWorld.Get(), Wave, 1.f, Pitch);
}

void FCourtAudio::Play(const FString& Id)
{
    if (!bEffects || Id == TEXT("court")) return;
    const bool bTile = Id == TEXT("move") || Id == TEXT("drop") || Id == TEXT("flip");
    const float Pitch = bTile ? FMath::FRandRange(.96f, 1.04f) : 1.f;
    if (UAudioComponent* Voice = CreateVoice(Id, false, Pitch))
    {
        Effects.RemoveAll([](const TWeakObjectPtr<UAudioComponent>& Item) { return !Item.IsValid(); });
        Effects.Emplace(Voice);
        Voice->Play();
        // Procedural waves keep requesting buffers past the last PCM frame.
        Voice->StopDelayed(Clips[Id]->Num() / (CourtAudio::MonoBytesPerSecond * Pitch) + .06f);
    }
}

void FCourtAudio::SetMusic(bool Enabled)
{
    bMusic = Enabled;
    if (!Enabled)
    {
        if (Music.IsValid()) Music->FadeOut(.65f, 0.f);
        Music.Reset();
    }
    else if (!Music.IsValid())
    {
        Music = CreateVoice(TEXT("court"), true, 1.f);
        if (Music.IsValid()) Music->FadeIn(1.2f, .63f);
    }
}

void FCourtAudio::FadeEffects()
{
    for (const auto& Item : Effects)
        if (Item.IsValid()) Item->FadeOut(.045f, 0.f);
    Effects.Reset();
}

void FCourtAudio::SetEffects(bool Enabled)
{
    bEffects = Enabled;
    if (!Enabled) FadeEffects();
}

void FCourtAudio::Stop()
{
    if (Music.IsValid()) Music->FadeOut(.35f, 0.f);
    Music.Reset();
    FadeEffects();
    ActiveWorld.Reset();
    Clips.Reset();
}
