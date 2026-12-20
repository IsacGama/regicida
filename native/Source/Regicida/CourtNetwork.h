#pragma once

#include "CoreMinimal.h"
#include "Containers/Queue.h"

class FJsonObject;
class FJsonValue;
class IWebSocket;

// Game-thread API. Tick even while a menu or the board is paused.
// Socket.IO's default namespace over a direct Engine.IO v4 WebSocket.
class FCourtNetwork : public TSharedFromThis<FCourtNetwork>
{
public:
    ~FCourtNetwork();

    TFunction<void(const FString&, TSharedPtr<FJsonObject>)> OnEvent;
    TFunction<void(const TArray<TSharedPtr<FJsonValue>>&)> OnRooms;
    TFunction<void(bool)> OnConnection;
    TFunction<void(const FString&)> OnProblem;

    void Connect(const FString& ServerUrl);
    void Disconnect();
    bool IsReady() const;
    void Tick(float Dt);
    void Emit(const FString& Event, const TSharedPtr<FJsonObject>& Payload);
    void Leave();

private:
    enum class EStage : uint8 { Offline, Opening, JoiningNamespace, Resuming, Ready };
    using FInbox = TQueue<FString, EQueueMode::Mpsc>;

    void Open();
    void CloseTransport();
    void Retry();
    void Receive(const FString& Packet);
    void Dispatch(const FString& Event, const TSharedPtr<FJsonObject>& Payload);
    void Ready();
    void ForgetSeat();
    void FlushLobby();
    void SendLeave(const FString& Id);

    TSharedPtr<IWebSocket> Socket;
    TSharedPtr<FInbox, ESPMode::ThreadSafe> Inbox;
    EStage Stage = EStage::Offline;
    FString Endpoint;
    float TimeLeft = 0.f;
    float HeartbeatWindow = 45.f;
    int32 Failures = 0;

    FString PendingAdmission;
    bool bListPending = false;
    bool bAdmitting = false;
    bool bCancelAdmission = false;
    FString RoomId;
    FString DisplayName;
    FString ReconnectToken;
};
