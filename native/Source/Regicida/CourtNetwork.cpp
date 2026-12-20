#include "CourtNetwork.h"

#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "IWebSocket.h"
#include "Modules/ModuleManager.h"
#include "Policies/CondensedJsonPrintPolicy.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"
#include "WebSocketsModule.h"

namespace CourtWire
{
    FString MakeEndpoint(FString Url)
    {
        Url.TrimStartAndEndInline();
        FString Scheme = TEXT("ws://");
        if (Url.RemoveFromStart(TEXT("https://")) || Url.RemoveFromStart(TEXT("wss://")))
        {
            Scheme = TEXT("wss://");
        }
        else if (!Url.RemoveFromStart(TEXT("http://")))
        {
            Url.RemoveFromStart(TEXT("ws://"));
        }
        int32 Cut;
        if (Url.FindChar(TEXT('?'), Cut)) Url.LeftInline(Cut);
        if (Url.FindChar(TEXT('#'), Cut)) Url.LeftInline(Cut);
        while (Url.RemoveFromEnd(TEXT("/"))) {}
        if (Url.IsEmpty() || Url.StartsWith(TEXT("/")) || Url.Contains(TEXT("://"))
            || Url.Contains(TEXT(" ")) || Url.Contains(TEXT("@")))
        {
            return {};
        }
        if (!Url.EndsWith(TEXT("/socket.io"))) Url += TEXT("/socket.io");
        return Scheme + Url + TEXT("/?EIO=4&transport=websocket");
    }

    FString Encode(const FString& Event, const TSharedPtr<FJsonObject>& Payload)
    {
        TArray<TSharedPtr<FJsonValue>> Arguments;
        Arguments.Add(MakeShared<FJsonValueString>(Event));
        if (Payload) Arguments.Add(MakeShared<FJsonValueObject>(Payload));

        FString Json;
        const auto Writer = TJsonWriterFactory<TCHAR, TCondensedJsonPrintPolicy<TCHAR>>::Create(&Json);
        FJsonSerializer::Serialize(Arguments, Writer);
        return TEXT("42") + Json;
    }
}

FCourtNetwork::~FCourtNetwork()
{
    CloseTransport();
}

void FCourtNetwork::Connect(const FString& ServerUrl)
{
    const FString Url = CourtWire::MakeEndpoint(ServerUrl);
    if (Url.IsEmpty())
    {
        Disconnect();
        if (OnProblem) OnProblem(TEXT("Informe o endereço do servidor."));
        return;
    }
    if (Endpoint.Equals(Url, ESearchCase::CaseSensitive))
    {
        if (!Socket) Open();
        return;
    }
    // Credentials belong exclusively to the previous server.
    if (!Endpoint.IsEmpty()) Disconnect();
    Endpoint = Url;
    Open();
}

void FCourtNetwork::Open()
{
    auto& Module = FModuleManager::LoadModuleChecked<FWebSocketsModule>(TEXT("WebSockets"));
    Socket = Module.CreateWebSocket(Endpoint, FString());
    Stage = EStage::Opening;
    TimeLeft = 12.f;

    // Each transport has a fresh queue. Late callbacks on a replaced socket
    // cannot touch the new connection, the game thread, or a destroyed HUD.
    const auto Messages = MakeShared<FInbox, ESPMode::ThreadSafe>();
    Inbox = Messages;
    Socket->OnMessage().AddLambda([Messages](const FString& Text) { Messages->Enqueue(Text); });
    Socket->OnConnectionError().AddLambda([Messages](const FString&) { Messages->Enqueue(TEXT("1")); });
    Socket->OnClosed().AddLambda([Messages](int32, const FString&, bool) { Messages->Enqueue(TEXT("1")); });
    Socket->Connect();
}

void FCourtNetwork::CloseTransport()
{
    Stage = EStage::Offline;
    Inbox.Reset();
    if (Socket)
    {
        Socket->Close(1000, FString());
        Socket.Reset();
    }
}

void FCourtNetwork::Disconnect()
{
    const bool bNotify = Stage == EStage::Ready;
    CloseTransport();
    Endpoint.Reset();
    PendingAdmission.Reset();
    bListPending = false;
    Failures = 0;
    ForgetSeat();
    if (bNotify && OnConnection) OnConnection(false);
}

void FCourtNetwork::ForgetSeat()
{
    RoomId.Reset();
    ReconnectToken.Reset();
    DisplayName.Reset();
    bAdmitting = false;
    bCancelAdmission = false;
}

bool FCourtNetwork::IsReady() const
{
    return Stage == EStage::Ready && Socket && Socket->IsConnected();
}

void FCourtNetwork::Retry()
{
    const bool bNotify = Stage == EStage::Ready;
    const bool bUnconfirmed = bAdmitting && !bCancelAdmission && ReconnectToken.IsEmpty();
    // If admission may already have succeeded, repeating it would create
    // duplicate seats or rooms. Only resume a confirmed seat, by its token.
    if (bAdmitting || bCancelAdmission) ForgetSeat();
    CloseTransport();
    TimeLeft = FMath::Min(5.f, 0.3f * (1 << FMath::Min(Failures, 5)));
    ++Failures;
    if (bNotify && OnConnection) OnConnection(false);
    if (bUnconfirmed && OnProblem)
        OnProblem(TEXT("A entrada na mesa não foi confirmada. Tente novamente."));
    else if (Failures == 4 && OnProblem)
        OnProblem(TEXT("Servidor indisponível. Tentando reconectar…"));
}

void FCourtNetwork::Tick(float Dt)
{
    if (Endpoint.IsEmpty()) return;
    // User callbacks can replace the network owner while dispatching.
    [[maybe_unused]] const auto KeepAlive = AsShared();
    TimeLeft -= FMath::Max(0.f, Dt);
    if (!Socket)
    {
        if (TimeLeft <= 0.f) Open();
        return;
    }

    FString Packet;
    while (Inbox && Inbox->Dequeue(Packet)) Receive(Packet);
    if (Socket && TimeLeft <= 0.f) Retry();
}

void FCourtNetwork::Receive(const FString& Packet)
{
    if (Packet.IsEmpty()) return;
    if (Packet == TEXT("1") || Packet == TEXT("41") || Packet.StartsWith(TEXT("44")))
    {
        Retry();
        return;
    }
    if (Packet[0] == TEXT('2'))
    {
        // Engine.IO v4 pings originate at the server.
        Socket->Send(TEXT("3") + Packet.Mid(1));
        TimeLeft = HeartbeatWindow;
        return;
    }
    if (Stage == EStage::Opening && Packet[0] == TEXT('0'))
    {
        TSharedPtr<FJsonObject> Handshake;
        double Interval = 0, Timeout = 0;
        if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Packet.Mid(1)), Handshake)
            || !Handshake || !Handshake->TryGetNumberField(TEXT("pingInterval"), Interval)
            || !Handshake->TryGetNumberField(TEXT("pingTimeout"), Timeout))
        {
            Retry();
            return;
        }
        HeartbeatWindow = FMath::Clamp(static_cast<float>((Interval + Timeout) / 1000.0), 1.f, 300.f);
        Stage = EStage::JoiningNamespace;
        TimeLeft = 12.f;
        Socket->Send(TEXT("40"));
        return;
    }
    if (Stage == EStage::JoiningNamespace && Packet.StartsWith(TEXT("40")))
    {
        if (!RoomId.IsEmpty() && !ReconnectToken.IsEmpty())
        {
            Stage = EStage::Resuming;
            TimeLeft = 12.f;
            const auto Seat = MakeShared<FJsonObject>();
            Seat->SetStringField(TEXT("roomId"), RoomId);
            Seat->SetStringField(TEXT("displayName"), DisplayName);
            Seat->SetStringField(TEXT("reconnectToken"), ReconnectToken);
            Socket->Send(CourtWire::Encode(TEXT("join_room"), Seat));
        }
        else Ready();
        return;
    }
    if ((Stage != EStage::Ready && Stage != EStage::Resuming) || !Packet.StartsWith(TEXT("42["))) return;

    TArray<TSharedPtr<FJsonValue>> Args;
    if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Packet.Mid(2)), Args)
        || Args.Num() < 2 || !Args[0] || Args[0]->Type != EJson::String || !Args[1]) return;
    const FString Event = Args[0]->AsString();
    if (Event == TEXT("room_list") && Args[1]->Type == EJson::Array)
    {
        if (OnRooms) OnRooms(Args[1]->AsArray());
    }
    else if (Args[1]->Type == EJson::Object)
    {
        Dispatch(Event, Args[1]->AsObject());
    }
}

void FCourtNetwork::Ready()
{
    Stage = EStage::Ready;
    TimeLeft = HeartbeatWindow;
    Failures = 0;
    FlushLobby();
    if (OnConnection) OnConnection(true);
}

void FCourtNetwork::Dispatch(const FString& Event, const TSharedPtr<FJsonObject>& Payload)
{
    if (!Payload) return;
    if (Event == TEXT("room_created"))
    {
        if (!bAdmitting || bCancelAdmission) return;
        Payload->TryGetStringField(TEXT("roomId"), RoomId);
    }
    else if (Event == TEXT("game_state"))
    {
        FString Id, Token;
        if (!Payload->TryGetStringField(TEXT("roomId"), Id)
            || !Payload->TryGetStringField(TEXT("reconnectToken"), Token)) return;
        if (bCancelAdmission)
        {
            SendLeave(Id);
            ForgetSeat();
            if (Stage == EStage::Resuming) Ready();
            else FlushLobby();
            return;
        }
        if (!bAdmitting && RoomId.IsEmpty()) return; // packet already in flight at Leave()
        if (!RoomId.IsEmpty() && Id != RoomId) return;
        bAdmitting = false;
        RoomId = Id;
        ReconnectToken = Token;
        if (Stage == EStage::Resuming) Ready();
    }
    else if (Event == TEXT("error"))
    {
        FString Code;
        Payload->TryGetStringField(TEXT("code"), Code);
        const bool bCancelled = bCancelAdmission;
        if (bAdmitting || Stage == EStage::Resuming
            || Code == TEXT("RECONNECT_FAILED") || Code == TEXT("NO_ROOM"))
        {
            ForgetSeat();
        }
        if (Stage == EStage::Resuming) Ready();
        else FlushLobby();
        if (bCancelled) return;
    }
    if (OnEvent) OnEvent(Event, Payload);
}

void FCourtNetwork::Emit(const FString& Event, const TSharedPtr<FJsonObject>& Payload)
{
    if (Event == TEXT("leave_room"))
    {
        Leave();
        return;
    }
    if (Event == TEXT("list_rooms"))
    {
        bListPending = true;
        FlushLobby();
        return;
    }
    if (Event == TEXT("create_room") || Event == TEXT("join_room"))
    {
        if (!Payload || (!bCancelAdmission && (bAdmitting || !RoomId.IsEmpty()))) return;
        PendingAdmission = CourtWire::Encode(Event, Payload);
        Payload->TryGetStringField(TEXT("displayName"), DisplayName);
        FlushLobby();
        return;
    }
    // Old turns, votes, and chat must never be replayed across a reconnect.
    if (IsReady()) Socket->Send(CourtWire::Encode(Event, Payload));
    else if (OnProblem) OnProblem(TEXT("Aguarde a reconexão antes de jogar."));
}

void FCourtNetwork::FlushLobby()
{
    if (!IsReady() || bCancelAdmission) return;
    if (bListPending)
    {
        bListPending = false;
        Socket->Send(CourtWire::Encode(TEXT("list_rooms"), nullptr));
    }
    if (!PendingAdmission.IsEmpty() && !bAdmitting && RoomId.IsEmpty())
    {
        bAdmitting = true;
        Socket->Send(PendingAdmission);
        PendingAdmission.Reset();
    }
}

void FCourtNetwork::SendLeave(const FString& Id)
{
    const auto Payload = MakeShared<FJsonObject>();
    Payload->SetStringField(TEXT("roomId"), Id);
    Socket->Send(CourtWire::Encode(TEXT("leave_room"), Payload));
}

void FCourtNetwork::Leave()
{
    PendingAdmission.Reset();
    bListPending = false;
    if (bAdmitting || Stage == EStage::Resuming)
    {
        // The server can still admit us. Leave immediately upon its reply.
        bCancelAdmission = true;
        return;
    }
    if (!RoomId.IsEmpty() && IsReady()) SendLeave(RoomId);
    ForgetSeat();
}
