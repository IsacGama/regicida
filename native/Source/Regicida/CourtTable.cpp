#include "CourtTable.h"
#include "Camera/CameraActor.h"
#include "Camera/CameraComponent.h"
#include "GameFramework/PlayerController.h"
#include "Engine/World.h"
#include "Engine/Texture2D.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/PointLightComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "ProceduralMeshComponent.h"

namespace TableArt
{
using V=FVector;
using UV=FVector2D;
using C=FLinearColor;
static C Color(uint32 Hex)
{
    return FLinearColor::FromSRGBColor(FColor(0xff000000|Hex));
}
static UProceduralMeshComponent* Part(AActor* Parent)
{
    auto* M=NewObject<UProceduralMeshComponent>(Parent);
    M->SetupAttachment(Parent->GetRootComponent());
    M->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    M->SetCanEverAffectNavigation(false);
    M->RegisterComponent();
    return M;
}
struct FShape
{
    TArray<V> P, N;
    TArray<int32> Ind;
    TArray<UV> Tex;
    TArray<C> Colors;
    void Quad(V A,V B,V D,V E,C Tone, float Repeat=1)
    {
        int32 I=P.Num();
        V Normal=V::CrossProduct(D-A,B-A).GetSafeNormal();
        P.Append({A,B,D,E});
        Tex.Append({UV(0,0),UV(Repeat,0),UV(Repeat,Repeat),UV(0,Repeat)});
        for(int J=0;J<4;++J){Colors.Add(Tone);N.Add(Normal);}
        Ind.Append({I,I+1,I+2,I,I+2,I+3});
    }
    void Face(float X,float Y,float Z,float Half,C Tone,float Repeat=1,bool Back=false)
    {
        float W=Back?-Half:Half;
        Quad({X+Half,Y-W,Z},{X+Half,Y+W,Z},{X-Half,Y+W,Z},{X-Half,Y-W,Z},Tone,Repeat);
    }
    // A sequence of chamfered square profiles makes a continuous moulding.
    void Band(float A,float Z,float B,float H,C Tone,float Bevel=0.1f)
    {
        auto Loop=[Bevel](double S,double Alt){
            double T=S*(1.-Bevel);
            return TArray<V>{{S,-T,Alt},{S,T,Alt},{T,S,Alt},{-T,S,Alt},{-S,T,Alt},{-S,-T,Alt},{-T,-S,Alt},{T,-S,Alt}};
        };
        auto L=Loop(A,Z), R=Loop(B,H);
        for(int I=0;I<8;I++) {int J=(I+1)%8; Quad(L[I],L[J],R[J],R[I],Tone);}
    }
    void Diamond(float X,float Y,float Z,float W,float Depth,C Tone)
    {
        Quad({X+Depth,Y,Z},{X,Y+W,Z},{X-Depth,Y,Z},{X,Y-W,Z},Tone);
    }
    void Publish(UProceduralMeshComponent* Mesh,int Index,UMaterialInterface* Mat)
    {
        Mesh->CreateMeshSection_LinearColor(Index,P,Ind,N,Tex,Colors,TArray<FProcMeshTangent>{},false,false);
        Mesh->SetMaterial(Index,Mat);
    }
};
static V Stack(int I,int N) {return {130.-130.*I,-385.,-14.0+10.6*N};}
static float Ease(float F){return FMath::SmoothStep(0.f,1.f,F);}
}

using namespace TableArt;
ACourtTable::ACourtTable()
{
    RootComponent=CreateDefaultSubobject<USceneComponent>(TEXT("TableOrigin"));
}

void ACourtTable::Build(APlayerController* PC)
{
    auto Art=[](const FString& Name){return LoadObject<UTexture2D>(nullptr, *(TEXT("/Game/Court/")+Name+TEXT(".")+Name));};
    for(FString Name : {TEXT("M_Vertex"),TEXT("M_Gold"),TEXT("M_Glow"),TEXT("M_Paper"),TEXT("M_Oak"),TEXT("M_Enamel")})
    {
        auto* M=LoadObject<UMaterialInterface>(nullptr, *(TEXT("/Game/Court/")+Name+TEXT(".")+Name));
        if(!M) {UE_LOG(LogTemp,Fatal,TEXT("Falta o material %s. Execute native/Tools/prepare.sh"), *Name);}
        Materials.Add(M);
    }
    auto* FrontMap=Art(TEXT("front_tile"));
    auto* BackMap=Art(TEXT("back_tile"));
    if(!FrontMap || !BackMap)
    {
        UE_LOG(LogTemp,Fatal,TEXT("Falta a arte das fichas. Execute native/Tools/prepare.sh --materials"));
    }
    AnonymousBack=UMaterialInstanceDynamic::Create(Materials[3],this);
    AnonymousBack->SetTextureParameterValue(TEXT("Artwork"),BackMap);
    for(int I=0;I<6;++I)
    {
        Crests.Add(Art(Court::Family(I).ToLower()));
        auto MakeFace=[&](UTexture2D* Map,float Contrast)
        {
            auto* Face=UMaterialInstanceDynamic::Create(Materials[5],this);
            Face->SetTextureParameterValue(TEXT("Artwork"),Crests.Last());
            Face->SetTextureParameterValue(TEXT("Parchment"),Map);
            Face->SetScalarParameterValue(TEXT("InkContrast"),Contrast);
            return Face;
        };
        Faces.Add(MakeFace(FrontMap,1.55f));
        DarkFaces.Add(MakeFace(BackMap,.94f));
    }
    DayMap=Art(TEXT("atlas"));NightMap=Art(TEXT("night"));
    Paper=UMaterialInstanceDynamic::Create(Materials[3],this);
    SetNight(false);
    CreateFurniture();
    for(auto& T:Pieces) CreateTile(T);
    Props.Build(this, Materials[0],Materials[1],Materials[2]);
    auto* Sun=NewObject<UDirectionalLightComponent>(this);
    Sun->SetMobility(EComponentMobility::Movable);
    Sun->SetWorldRotation(FRotator(-53,38,0));
    Sun->SetLightColor(C(1,.86f,.68f)); Sun->SetIntensity(2.65f);
    Sun->DynamicShadowDistanceMovableLight=3400;
    Sun->LightSourceAngle=4.f;
    Sun->RegisterComponent();
    auto* Fill=NewObject<UDirectionalLightComponent>(this);
    Fill->SetMobility(EComponentMobility::Movable);
    Fill->SetWorldRotation(FRotator(-32,-127,0));
    Fill->SetLightColor(C(.52f,.72f,1)); Fill->SetIntensity(1.95f); Fill->SetCastShadows(false);
    Fill->RegisterComponent();
    Eye=GetWorld()->SpawnActor<ACameraActor>();
    auto* Lens=Eye->GetCameraComponent();
    Lens->bConstrainAspectRatio=false;
    Lens->bOverrideAspectRatioAxisConstraint=true;
    Lens->AspectRatioAxisConstraint=AspectRatio_MaintainXFOV;
    Lens->SetFieldOfView(44.f);
    FPostProcessSettings& FX=Lens->PostProcessSettings;
    FX.bOverride_VignetteIntensity=true; FX.VignetteIntensity=.52f;
    FX.bOverride_BloomIntensity=true; FX.BloomIntensity=.26f;
    FX.bOverride_AmbientOcclusionIntensity=true;FX.AmbientOcclusionIntensity=1.3f;
    FX.bOverride_AmbientOcclusionRadius=true;FX.AmbientOcclusionRadius=38.f;
    PC->bAutoManageActiveCameraTarget=false;
    PC->SetViewTarget(Eye);
    ShowMenu();
}

void ACourtTable::SetNight(bool Night)
{
    Paper->SetTextureParameterValue(TEXT("Artwork"),Night?NightMap:DayMap);
}

void ACourtTable::CreateFurniture()
{
    auto* M=Part(this);
    C Brass=Color(0xe3aa54),Rich=Color(0xffd582),Oak=Color(0x482217),Green=Color(0x0e312f);
    FShape Wood,Metal,Edge,Map;
    Wood.Face(0,0,-20,2600,C(.8f,.75f,.7f),4);
    auto* W=UMaterialInstanceDynamic::Create(Materials[4],this);
    W->SetTextureParameterValue(TEXT("Artwork"),LoadObject<UTexture2D>(nullptr,TEXT("/Game/Court/walnut.walnut")));
    Wood.Publish(M,0,W);
    Edge.Band(298,-20,304,-16,Oak,.048);
    Edge.Band(304,-16,304,-5,Oak,.048);
    Edge.Band(304,-5,300,-1,Color(0x9d532b),.048);
    Edge.Band(300,-1,270,-1,Green,.048);
    Edge.Face(0,0,-2,282,Oak);
    Metal.Band(304.2f,-14,304.2f,-11,Brass,.048);
    Metal.Band(301,-1,299,1,Rich,.048);
    Metal.Band(299,1,296,-.4f,Brass,.048);
    Metal.Band(293,0,292,0,Brass,.048);
    Metal.Band(278,0,276,1.6f,Rich,.027);
    Metal.Band(276,1.6f,273,.1f,Brass,.027);
    for(int I=-11;I<=11;I++)
    {
        float D=I*24;
        float S=(I%3==0)?4:1.6f;
        for(int J:{-1,1}) { Metal.Diamond(J*285,D,.2f,S,S,Rich); Metal.Diamond(D,J*285,.2f,S,S,Rich); }
    }
    for(int I:{-1,1})for(int J:{-1,1})
    {
        Metal.Diamond(I*282,J*282,2,10,10,Brass);
        Edge.Diamond(I*282,J*282,2.2f,6,6,Color(0x86232a));
        Metal.Diamond(I*282,J*282,2.35f,2,2,Rich);
    }
    for(int I=0;I<3;I++)
    {
        float X=Stack(I,0).X;
        Edge.Face(X,-385,-19.7f,48,Green);
        for(int J:{-1,1})for(int K:{-1,1}) Metal.Diamond(X+J*43,-385+K*43,-19.4f,2.8f,2.8f,Brass);
    }
    Edge.Publish(M,1,Materials[0]);Metal.Publish(M,2,Materials[1]);
    Map.Face(0,0,0,274,C(.88f,.88f,.9f));
    Map.Publish(M,3,Paper);
}

void ACourtTable::CreateTile(FTile& T)
{
    T.Mesh=Part(this);
    FShape Body,Frame,Front,Back;
    Body.Band(33,-5,36,-2,Color(0x603521));
    Body.Band(36,-2,36,3,Color(0x462417));
    Body.Band(36,3,34,4.7f,Color(0x8c4925));
    Body.Band(34,4.7f,27,4.65f,Color(0x251816));
    Body.Band(27,-4.85f,33,-5,Color(0x241919));
    Frame.Band(35.9f,-1.55f,36.15f,-.15f,Color(0xb47a3d));
    Frame.Band(35,4,33,5.3f,Color(0xf3c978));
    Frame.Band(33,5.3f,31.5f,4.8f,Color(0xab6322));
    Frame.Band(31.6f,-5.25f,33,-5,Color(0xe0a951));
    // Both physical faces exist throughout a flip. Roll reverses Y on the
    // underside, so invert the U axis there once to keep the map upright.
    Front.Face(0,0,5.02f,29.5f,C::White);
    Back.Face(0,0,-5.02f,29.5f,C::White,1,true);
    for(int I:{-1,1})for(int J:{-1,1})
    {
        Frame.Diamond(I*29,J*29,5.18f,2,2,Color(0xffdf83));
        Frame.Diamond(I*29,J*29,-5.18f,2,2,Color(0xdcb05e));
    }
    Body.Publish(T.Mesh,0,Materials[0]);Frame.Publish(T.Mesh,1,Materials[1]);
    Front.Publish(T.Mesh,2,AnonymousBack);
    Back.Publish(T.Mesh,3,AnonymousBack);
}

void ACourtTable::Paint(FTile& T,int32 Id,bool Dark)
{
    // A face-down pile slot is anonymous on both sides, including its rim.
    // Only a public tile turned dark during Intrigue has a crest on the back.
    const bool Known=Faces.IsValidIndex(Id);
    const bool MarkBack=Known && Dark;
    T.Mesh->SetMaterial(2,Known ? Faces[Id].Get() : AnonymousBack.Get());
    T.Mesh->SetMaterial(3,MarkBack ? DarkFaces[Id].Get() : AnonymousBack.Get());
    const C Neutral=Color(0x163532);
    const C Accent=Known ? Court::Ink(Id) : Neutral;
    FShape Trim;
    Trim.Band(31.8f,4.94f,29.5f,5.1f,Accent,.058f);
    Trim.Band(29.5f,-5.1f,31.8f,-5.15f,MarkBack ? Accent : Neutral,.058f);
    if(MarkBack)
    {
        for(float D:{-4.f,4.f}) Trim.Diamond(-30,D,-5.25f,3.8f,2.1f,Color(0xf5a136));
    }
    Trim.Publish(T.Mesh,4,Materials[0]);
}
UTexture2D* ACourtTable::Shield(int Id) const {return Crests.IsValidIndex(Id)?Crests[Id].Get():nullptr;}
FVector ACourtTable::Position(int32 K) const {return K>=0 && K<124 ? Targets[K] : V::ZeroVector;}
FVector ACourtTable::PileLabel(int I) const {return Stack(I,0)+V(-48,0,4);}

void ACourtTable::ShowMenu()
{
    Menu=true; Time=Length=0;Scored=false;
    Props.SetCrown({38,103,1},-18.f);
    for(int I=0;I<36;I++)
    {
        auto& T=Pieces[I]; T.Id.Reset(); T.Key=-1;
        Paint(T,I<6 ? I : INDEX_NONE,false);
        V P; float Angle;
        if(I<6)
        {
            const double A=FMath::DegreesToRadians(-82.+I*32.);
            P=V(32.-166.*cos(A),102.+166.*sin(A),5.6);
            Angle=-I*13+31;
        }
        else
        {
            int J=(I-6)/10;
            P={155.+J*44.,-115.+J*95.,5.6+10.65*((I-6)%10)};
            Angle=FMath::Sin(float(I)*8)*5;
        }
        T.Mesh->SetWorldLocationAndRotation(P,FRotator(0,Angle,I<6?0:180));
        T.Mesh->SetVisibility(true);
    }
}

void ACourtTable::Arrange(const Court::FState& State,bool Intro,bool Instant)
{
    using namespace Court;
    bool Fresh=Menu;
    Menu=false;Dealing=Fresh && Intro && !Instant;
    Scored=!State.Expand() && !State.Intrigue();
    Props.SetCrown({155,412,Scored?-19.0:-540.0},32);
    float Row=(State.MinR+State.MaxR)*.5f,Col=(State.MinC+State.MaxC)*.5f;
    for(int K=0;K<Pile;K++) Targets[K]=V((Row-K/11)*76.,(K%11-Col)*76.,5.65);
    for(int I=0;I<3;I++) Targets[Pile+I]=Stack(I,State.Hidden[I]);

    // Bind opaque, face-down slots to their disclosed ID only upon reveal.
    // Matches always follow the server ID, including recentred boards.
    int32 Bound[36]; TSet<int32> Taken;
    for(int I=0;I<36;I++)
    {
        Bound[I]=-1;
        if(Fresh || Pieces[I].Id.IsEmpty()) continue;
        for(int K=0;K<Pile+3;K++)
            if(Pieces[I].Id==State.Slots[K].Id && !Taken.Contains(K))
            {Bound[I]=K;Taken.Add(K);break;}
    }
    for(int K=0;K<Pile+3;K++)
    {
        if(!State.Slots[K].Valid() || Taken.Contains(K)) continue;
        int Index=-1;
        for(int I=0;I<36;I++)
        {
            if(Bound[I]!=-1) continue;
            if(Index<0) Index=I;
            if(!Fresh && K>=Pile && Pieces[I].Key==K && Pieces[I].End.Equals(Targets[K],.5)){Index=I;break;}
        }
        if(Index>=0){ Bound[Index]=K;Taken.Add(K); }
    }
    int N[3]={0,0,0};
    Time=0; Length=Dealing?2.05f:0;Hit=Swapping=false;
    bool Placed=false;
    for(int I=0;I<36;++I)
    {
        auto& T=Pieces[I];int K=Bound[I];
        T.Raised=0; T.Start=T.Mesh->GetComponentLocation();T.PrevRoll=T.Roll;
        T.Jump=T.Flip=false;T.Offset=0;T.Height=0;
        if(K<0)
        {
            int P=0;
            while(P<3 && N[P]>=State.Hidden[P])P++;
            if(P>=3){T.Mesh->SetVisibility(false);continue;}
            T.End=Stack(P,N[P]++);T.Roll=180;T.Key=Pile+P;
            if(Fresh || !T.Id.IsEmpty())Paint(T,INDEX_NONE,false);
            T.Id.Reset();
        }
        else
        {
            const auto& S=State.Slots[K];
            const bool Reveal=T.Id!=S.Id;
            T.End=Targets[K];T.Roll=S.Dark?180.f:0.f;
            if(Fresh || Reveal || T.Roll!=T.PrevRoll) Paint(T,S.HouseId,S.Dark);
            if(!Fresh && K!=T.Key && !Reveal)
            {
                T.Jump=true;
                if(T.Key>=Pile){Placed=true;T.Height=103;}
                else {Swapping=true;T.Height=S.Dark?112:27;}
            }
            T.Flip=(!Fresh && (Reveal || T.Roll!=T.PrevRoll));
            if(T.Flip && K>=Pile){T.Offset=.22f;T.Height=52;}
            T.Id=S.Id; T.Key=K;
        }
        T.Mesh->SetVisibility(true);
        if(Dealing)
        {
            T.Offset=float(I%12)*.076f+.073f*(I/12);
            T.Start=V(50.*sin(I*1.3),40.*cos(I*.8),12.+(I%12)*11.4);
            T.PrevRoll=180;T.Jump=true;T.Height=98+I%5*11.f;
        }
        else if(Fresh || Instant) {T.Start=T.End;T.PrevRoll=T.Roll;T.Offset=0;T.Jump=T.Flip=false;}
        else if(T.Jump || T.Flip) Length=.74f;
        T.Mesh->SetWorldLocationAndRotation(T.Start,FRotator(0,0,T.PrevRoll));
    }
    if(Sound && !Instant)
    {
        if(Dealing)Sound(TEXT("shuffle"));
        else if(Placed||Swapping) Sound(TEXT("move"));
    }
}

void ACourtTable::Animate(float Delta,float Ratio,bool Top,float Zoom,int32 Selected,int32 Hover)
{
    Clock+=Delta;
    Props.Tick(Clock);
    Blend=FMath::FInterpTo(Blend,Menu?0.f:1.f,Delta,5.8f);
    const float Elev=FMath::Lerp(31.f+(float)sin(Clock*.38)*1.5f,Top?87.f:57.f,Blend);
    const float Spin=(1.f-Blend)*(-16.f+4.f*(float)sin(Clock*.29));
    const FRotator Aim(-Elev,Spin,0);
    const float D=FMath::Lerp(890.f,(Top?1670.f:1475.f)*Zoom,Blend)*FMath::Max(1.f,Ratio/1.77778f);
    const V Focus=FMath::Lerp(V(-23,-8,41),V(Top?0:-27,35,12),double(Blend));
    Eye->SetActorLocationAndRotation(Focus-Aim.Vector()*D,Aim);
    if(Menu)return;
    Time+=Delta;
    if(!Hit && Length>0 && Time>=(Dealing?1.83f:(Swapping?.33f:.5f)))
    {
        if(Sound) Sound(Swapping?TEXT("flip"):TEXT("drop"));
        Hit=true;
    }
    for(auto& T:Pieces)
    {
        if(!T.Mesh->IsVisible())continue;
        float Duration=Dealing?.91f:(T.Jump?(Swapping?.71f:.53f):(T.Flip?.47f:.39f));
        float Progress=Length>0?FMath::Clamp((Time-T.Offset)/Duration,0.f,1.f):1;
        float A=Ease(Progress);
        V P=FMath::Lerp(T.Start,T.End,double(A));
        float Arc=4*Progress*(1-Progress);
        float Yaw=0,Pitch=0;
        if(Progress<1)
        {
            P.Z+=T.Height*Arc;
            if(Dealing)
            {
                P.X+=Arc*150.*sin(2*T.Offset+T.Key);
                P.Y+=Arc*95.*cos(T.Offset+T.Key);
                Yaw=Arc*95*(T.Key%2?1:-1);
            }
            else if(T.Jump && !Swapping) {Pitch=-Arc*13;Yaw=Arc*8;}
        }
        if(T.Id.IsEmpty())Yaw+=FMath::Sin(float(T.End.Z)*.7f)*1.7f*A;
        float Raise=T.Id.IsEmpty()?0:(T.Key==Selected?17:(T.Key==Hover?8:0));
        T.Raised=FMath::FInterpTo(T.Raised,Raise,Delta,15.f);
        P.Z+=T.Raised;
        float Roll=FMath::Lerp(T.PrevRoll,T.Roll,A);
        if(Progress<1 || !T.Mesh->GetComponentLocation().Equals(P,.01) || !T.Mesh->GetComponentRotation().Equals(FRotator(Pitch,Yaw,Roll),.01))
            T.Mesh->SetWorldLocationAndRotation(P,FRotator(Pitch,Yaw,Roll));
    }
}
