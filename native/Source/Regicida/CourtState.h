#pragma once
#include "CoreMinimal.h"
#include "Dom/JsonObject.h"

// All coordinates sent on the wire are (row, column). Client-only keys
// 121..123 identify the three piles, separated from the 11x11 virtual grid.
namespace Court
{
using FObject = TSharedPtr<FJsonObject>;
using FValue = TSharedPtr<FJsonValue>;
using FValues = TArray<FValue>;
constexpr int32 Pile = 121;
inline FString Str(const FObject& O, const TCHAR* Key)
{
    FString Value;
    if (O) O->TryGetStringField(Key, Value);
    return Value;
}
inline int32 Int(const FObject& O, const TCHAR* Key)
{
    int32 Value = 0;
    if (O) O->TryGetNumberField(Key, Value);
    return Value;
}
inline bool Flag(const FObject& O, const TCHAR* Key)
{
    bool Value = false;
    if (O) O->TryGetBoolField(Key, Value);
    return Value;
}
inline FObject Obj(const FObject& O, const TCHAR* Key)
{
    const FObject* Value = nullptr;
    return O && O->TryGetObjectField(Key, Value) ? *Value : nullptr;
}
inline FValues Arr(const FObject& O, const TCHAR* Key)
{
    const FValues* Value = nullptr;
    return O && O->TryGetArrayField(Key, Value) ? *Value : FValues{};
}
inline int32 House(const FString& Id)
{
    return Id.Len() == 1 && Id[0]>= 'A' && Id[0]<='F' ? Id[0]-'A' : -1;
}
inline FString HouseKey(int32 Id) { return FString::Chr(TCHAR('A' + Id)); }
inline FString Family(int32 Id)
{
    static const TCHAR* Labels[]={TEXT("Avondale"),TEXT("Bearh"),TEXT("Drave"),TEXT("Gantis"),TEXT("Halvern"),TEXT("Naghar")};
    return Id>=0 && Id<6 ? Labels[Id] : TEXT("Neutra");
}
inline FLinearColor Ink(int32 Id)
{
    static const uint32 Colors[]={0x90bbe2,0x80ae5e,0xd84a39,0x31becf,0xffb435,0xad74ed};
    return FLinearColor::FromSRGBColor(FColor(0xff000000 | Colors[FMath::Clamp(Id,0,5)]));
}
inline const TCHAR* ObjectiveId(int32 Id)
{
    static const TCHAR* Is[]={TEXT("random"), TEXT("center_control"),TEXT("outer_border"),TEXT("largest_group"),TEXT("most_dispersion")};
    return Is[FMath::Clamp(Id,0,4)];
}
inline FString ObjectiveName(int32 Id)
{
    static const TCHAR* Words[]={TEXT("Sortear objetivo"),TEXT("Controle do centro"),TEXT("Domínio das bordas"),TEXT("Maior grupo"),TEXT("Dispersão")};
    return Words[FMath::Clamp(Id,0,4)];
}
inline bool Adjacent(int32 A, int32 B)
{
    return A>=0 && B>=0 && A<Pile && B<Pile && FMath::Abs(A/11-B/11)+FMath::Abs(A%11-B%11)==1;
}
struct FPiece
{
    FString Id;
    int32 HouseId = -1;
    bool Dark = false;
    bool Valid() const {return HouseId>=0;}
    void Read(const FValue& V)
    {
        if (!V || V->Type!=EJson::Object) return;
        const FObject O=V->AsObject();
        Id=Str(O,TEXT("id"));
        HouseId=House(Str(O,TEXT("house")));
        Dark=Str(O,TEXT("face"))==TEXT("dark");
    }
};
struct FState
{
    FObject Data;
    FValues Players;
    FString Phase, Room, Me, Turn;
    int32 Identity=-1, Objective=0, Count=0;
    int32 MinR=11, MinC=11, MaxR=-1, MaxC=-1;
    bool Host=false, Voted=false;
    FPiece Slots[Pile+3];
    int32 Hidden[3]={};
    TArray<int32> Legal;
    TArray<int32> Rank;
    bool MyTurn() const {return !Me.IsEmpty() && Me==Turn;}
    bool Expand() const {return Phase==TEXT("EXPANSION");}
    bool Intrigue() const {return Phase==TEXT("INTRIGUE");}
    bool Finished() const {return Phase==TEXT("FINISHED");}
    bool Playing() const {return !Phase.IsEmpty() && Phase!=TEXT("LOBBY");}
    bool Free(int32 K) const {return K>=0 && K<Pile && Slots[K].Valid() && !Slots[K].Dark;}
    bool CanSwap(int32 K) const
    {
        if (!Free(K)) return false;
        for (int D : {-11,-1,1,11}) if (Free(K+D) && Adjacent(K,K+D)) return true;
        return false;
    }
    FString Name(const FString& Id) const
    {
        for(const auto& P:Players) if(Str(P->AsObject(),TEXT("id"))==Id) return Str(P->AsObject(),TEXT("displayName")).Left(22);
        return Id==TEXT("neutral") ? TEXT("Casa neutra") : TEXT("—");
    }
    int32 Score(int32 H,bool Light=false) const
    {
        return Int(Obj(Obj(Data,TEXT("coronationResult")),Light?TEXT("lightOnlyScores"):TEXT("scores")),*HouseKey(H));
    }
    explicit FState(const FObject& Source=nullptr):Data(Source)
    {
        if (!Source) return;
        Phase=Str(Data,TEXT("phase")); Room=Str(Data,TEXT("roomId"));
        Me=Str(Data,TEXT("myId")); Turn=Str(Data,TEXT("currentTurnPlayerId"));
        Host=Flag(Data,TEXT("isHost")); Voted=Flag(Data,TEXT("hasVoted"));
        Identity=House(Str(Data,TEXT("myHouse")));
        Players=Arr(Data,TEXT("players"));
        for(int I=1; I<=4;++I) if(Str(Data,Playing()?TEXT("objective"):TEXT("selectedObjective"))==ObjectiveId(I)) Objective=I;
        if (!Playing()) return;
        auto Rows=Arr(Data,TEXT("board"));
        auto Tops=Arr(Data,TEXT("visibleTiles")), Counts=Arr(Data,TEXT("pileCounts"));
        if (Rows.Num()!=11 || Tops.Num()!=3 || Counts.Num()!=3) {Phase.Reset();return;}
        for(int I=0;I<3;++I)
        {
            Slots[Pile+I].Read(Tops[I]);
            Hidden[I]=FMath::Clamp(int(Counts[I]->AsNumber()),0,11);
        }
        for(int Row=0;Row<11;Row++)
        {
            auto& Columns=Rows[Row]->AsArray();
            if (Columns.Num()!=11) {Phase.Reset();return;}
            for(int C=0;C<11;C++)
            {
                auto& Slot=Slots[Row*11+C];
                Slot.Read(Columns[C]);
                if(!Slot.Valid()) continue;
                Count++; MinR=FMath::Min(MinR,Row); MaxR=FMath::Max(MaxR,Row);
                MinC=FMath::Min(MinC,C); MaxC=FMath::Max(MaxC,C);
            }
        }
        for(auto& Entry: Arr(Data,TEXT("successionLine"))) Rank.Add(House(Str(Entry->AsObject(),TEXT("house"))));
        if (!Expand()) return;
        if (!Count) {Legal.Add(60);return;}
        for(int K=0; K<Pile; ++K)
        {
            if(Slots[K].Valid() || FMath::Max(MaxR,K/11)-FMath::Min(MinR,K/11)>=6 ||
               FMath::Max(MaxC,K%11)-FMath::Min(MinC,K%11)>=6) continue;
            for(int D : {-11,-1,1,11})
                if(Adjacent(K,K+D) && Slots[K+D].Valid()) {Legal.Add(K);break;}
        }
    }
};
}
