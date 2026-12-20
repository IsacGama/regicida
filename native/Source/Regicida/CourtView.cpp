#include "CourtHUD.h"
#include "CourtTable.h"
#include "CourtNetwork.h"
#include "GameFramework/PlayerController.h"
#include "Engine/Canvas.h"
#include "Engine/Texture2D.h"
#include "CanvasItem.h"
#include "Engine/Engine.h"
#include "HAL/PlatformApplicationMisc.h"
#include "HAL/PlatformTime.h"
#include "Fonts/CompositeFont.h"
#include "Fonts/FontMeasure.h"
#include "Framework/Application/SlateApplication.h"
#include "Rendering/SlateRenderer.h"
#include "Kismet/KismetSystemLibrary.h"
#include "Misc/ConfigCacheIni.h"

using namespace Court;
namespace Herald
{
static FLinearColor RGB(uint32 Hex,float A=1.f)
{
    FLinearColor V=FLinearColor::FromSRGBColor(FColor(0xff000000|Hex));V.A=A;return V;
}
const FLinearColor Gold=RGB(0xe3bb77),Ivory=RGB(0xfff3d6),Dim=RGB(0xc1bba9),Sea=RGB(0x8edccb),
     Dark=RGB(0x0a171b),Edge=RGB(0x947345),InkBlue=RGB(0x11262b), Ruby=RGB(0xee9273);
static FString N(int32 I){return FString::FromInt(I);}
}
using namespace Herald;

void ACourtHUD::Text(const FString& Msg,float X,float Y,float Size,FLinearColor Tint,float Max,int Align,int Font)
{
    if(Msg.IsEmpty())return;
    float Point=FMath::Max(8,FMath::RoundToInt(Size*.77f*S));
    FString Id=N(Font)+TEXT("-")+N(Point);
    if(!Fonts.Contains(Id))
    {
        const TCHAR* File=Font==1?TEXT("Cinzel.ttf"):Font==2?TEXT("LatoBold.ttf"):TEXT("Lato.ttf");
        TSharedPtr<FCompositeFont> FamilyFont=MakeShared<FCompositeFont>();
        FamilyFont->DefaultTypeface.Fonts.Emplace(NAME_None,FPaths::ConvertRelativePathToFull(FPaths::ProjectDir()/TEXT("assets/fonts")/File),EFontHinting::Default,EFontLoadingPolicy::LazyLoad);
        Fonts.Add(Id,FSlateFontInfo(FamilyFont,Point));
    }
    const auto& Face=Fonts[Id];
    FVector2D Ext=FSlateApplication::Get().GetRenderer()->GetFontMeasureService()->Measure(Msg,Face);
    float K=Max>0 && Ext.X>S*Max?(S*Max)/Ext.X:1;
    FVector2D P(FMath::RoundToFloat(X0+S*X-Ext.X*K*Align*.5),FMath::RoundToFloat(Y0+S*Y-Ext.Y*K*.5));
    FCanvasTextItem Item(P,FText::FromString(Msg),Face,Tint);
    // Canvas checks UFont for the runtime atlas even with a custom Slate typeface.
    Item.Font=GEngine->GetMediumFont();
    Item.Scale=FVector2D(K,K);
    Canvas->DrawItem(Item);
}
void ACourtHUD::Box(float X,float Y,float Width,float Height,FLinearColor Hue)
{
    DrawRect(Hue,X0+S*X,Y0+S*Y,S*Width,S*Height);
}
void ACourtHUD::Line(float X,float Y,float X2,float Y2,FLinearColor Hue,float Thickness)
{
    DrawLine(X0+S*X,Y0+S*Y,X0+S*X2,Y0+S*Y2,Hue,FMath::Max(1.f,S*Thickness));
}
void ACourtHUD::Ribbon(float X,float Y,float Width)
{
    float Mid=X+Width/2;
    Line(X,Y,Mid-12,Y,Edge);Line(Mid+12,Y,X+Width,Y,Edge);
    for(int I:{-1,1})for(int J:{-1,1})Line(Mid+I*7,Y,Mid,Y+J*5,Gold,1.6f);
}
void ACourtHUD::Panel(float X,float Y,float Width,float Height)
{
    Box(X-6,Y-6,Width+12,Height+12,RGB(0x030608,.44f));
    Box(X,Y,Width,Height,RGB(0x0a171b,.97f));
    for(int J:{0,1})
    {
        Line(X,Y+J*Height,X+Width,Y+J*Height,Edge);
        Line(X+J*Width,Y,X+J*Width,Y+Height,Edge);
        for(int K:{0,1})
        {
            Line(X+J*Width+(1-2*J)*16,Y+K*Height,X+J*Width,Y+K*Height+(1-2*K)*16,Gold,1.5f);
        }
    }
}
bool ACourtHUD::Over(float X,float Y,float Width,float Height) const
{
    return !Consume && MX>=X && MX<X+Width && MY>=Y && MY<Y+Height;
}
bool ACourtHUD::Button(const FString& Label,float X,float Y,float Width,float Height,int Style,bool Enabled)
{
    bool Hot=Enabled && Over(X,Y,Width,Height);
    FLinearColor Bg=Style==1?(Hot?Ivory:Gold):Style==2?RGB(0x5c1d20):(Hot?RGB(0x264442):InkBlue);
    FLinearColor Border=Hot?Ivory:Style==1?Ivory:RGB(0x917046);
    if(!Enabled){Bg=RGB(0x162125);Border=RGB(0x484642);}
    Box(X,Y,Width,Height,Bg);
    for(int J:{0,1})
    {
        Line(X,Y+J*Height,X+Width,Y+J*Height,Border);
        Line(X+J*Width,Y,X+J*Width,Y+Height,Border);
    }
    if(Hot)Box(X,Y,4,Height,Style==1?Dark:Gold);
    Text(Label,X+Width/2,Y+Height/2,Height>54?23:18,!Enabled?RGB(0x81847d):Style==1?Dark:Ivory,Width-18,1,2);
    if(Hot && Click)
    {
        Click=false;EditField.Reset();Audio.Play(TEXT("select"));return true;
    }
    return false;
}
void ACourtHUD::Field(const FString& Key,const FString& Label,const FString& Value,float X,float Y,float Width)
{
    if(Over(X,Y+18,Width,48) && Click){EditField=Key;Click=false;}
    bool Active=EditField==Key;
    Text(Label,X,Y,17,Active?Sea:Dim,Width,0,2);
    Box(X,Y+18,Width,48,RGB(0x16272c));
    Line(X,Y+66,X+Width,Y+66,Active?Sea:Edge,Active?3:1);
    FString V=Key==TEXT("pass")?FString::ChrN(Value.Len(),TCHAR(0x2022)):Value;
    if(Active && FMath::Fmod(Elapsed,1.f)<.6f)V+=TEXT("|");
    Text(V,X+13,Y+42,21,Ivory,Width-22);
}
void ACourtHUD::Crest(int32 HouseId,float X,float Y,float Size)
{
    if(auto* Art=Table->Shield(HouseId))DrawTexture(Art,X0+S*X,Y0+S*Y,S*Size,S*Size,0,0,1,1);
}

void ACourtHUD::DrawHUD()
{
    Super::DrawHUD();
    if(!Table || !Canvas || !Net || !PlayerOwner)return;
    S=FMath::Min(Canvas->SizeX/1600.f,Canvas->SizeY/900.f);
    if(S<=0)return;
    W=Canvas->SizeX/S;H=Canvas->SizeY/S;X0=(W-1600)*.5f*S;Y0=(H-900)*.5f*S;
    float AX=-100,AY=-100;PlayerOwner->GetMousePosition(AX,AY); MX=(AX-X0)/S;MY=(AY-Y0)/S;
    Click=PlayerOwner->WasInputKeyJustPressed(EKeys::LeftMouseButton);
    if(AutoTest && TestClick.X>=0)
    {
        MX=TestClick.X;MY=TestClick.Y;Click=true;TestClick={-1,-1};
    }
    Hover=-1;
    Input();
    Consume=Modal!=EPanel::None;
    switch(Page)
    {
        case EPage::Main: MainMenu();break;
        case EPage::Create:case EPage::Join:RoomMenu();break;
        case EPage::Lobby:Lobby();break;
        case EPage::Playing:PlayView();break;
    }
    if(Consume) {Consume=false;ModalView();}
    if(Click)EditField.Reset();
    if(ErrorUntil>Elapsed)
    {
        Box(350,788,900,56,RGB(0x561d1b,.97f));Text(ErrorText,800,816,21,Ivory,850,1,2);
    }
}

void ACourtHUD::MainMenu()
{
    float Pad=X0/S;
    Box(-Pad,-H,Pad+345,H*3,RGB(0x061014,.96f));
    for(int I=0;I<125;I++)
    {
        float T=I/125.f;
        Box(345+I*4,-H,4,H*3,RGB(0x061014,.96f*(1-FMath::SmoothStep(0.f,1.f,T))));
    }
    Line(60,72,60,828,Edge);
    for(int Y:{72,828})for(int I:{-1,1})for(int J:{-1,1})Line(60+I*6,Y,60,Y+J*8,Gold,2);
    Text(TEXT("A   D I S P U T A   P E L O   T R O N O"),320,142,16,Gold,470,1,2);
    Text(TEXT("Regicida"),320,221,100,Ivory,480,1,1);
    Ribbon(123,291,394);
    for(int I=0;I<6;I++) Crest(I,134+63*I,320,56);
    if(Button(Admitting?TEXT("Preparando a mesa…"):TEXT("Jogar contra a IA"),125,422,390,66,1,!Admitting))Enter(true,false);
    if(Button(TEXT("Criar mesa"),125,506,390,58,0,!Admitting)){Page=EPage::Create;}
    if(Button(TEXT("Entrar em mesa"),125,580,390,58,0,!Admitting)){Page=EPage::Join;Net->Emit(TEXT("list_rooms"),nullptr);}
    if(Button(TEXT("Como jogar"),125,670,188,46))Modal=EPanel::Rules;
    if(Button(TEXT("Opções"),327,670,188,46))OpenSettings();
    Text(Online?TEXT("Servidor conectado"):TEXT("Conectando ao servidor…"),320,775,17,Online?Sea:Dim,400,1);
    if(Button(TEXT("Sair"),1450,814,106,44))UKismetSystemLibrary::QuitGame(this,PlayerOwner,EQuitPreference::Quit,false);
}
void ACourtHUD::ObjectiveView(int32 ObjId,float X,float Y)
{
    static const TCHAR* Hint[]={TEXT("Um dos quatro objetivos da mesa."),TEXT("Some as fichas no centro 4 × 4."),TEXT("Some as fichas nas bordas."),TEXT("Una o maior grupo de uma Casa."),TEXT("Forme mais grupos separados.")};
    Text(ObjectiveName(ObjId),X,Y,21,Gold,308,0,2);
    Text(Hint[ObjId],X,Y+29,18,Dim,308);
}
void ACourtHUD::RoomMenu()
{
    const bool Joining=Page==EPage::Join;
    Panel(86,65,635,770);
    Text(Joining?TEXT("Entrar em mesa"):TEXT("Criar mesa"),130,126,42,Ivory,530,0,1);
    Field(TEXT("nick"),TEXT("Seu nome"),Nick,130,201,255);
    Field(TEXT("pass"),TEXT("Senha da mesa  ·  opcional"),Password,405,201,270);
    Field(TEXT("server"),TEXT("Servidor  ·  cole um endereço com Ctrl + V"),Server,130,308,545);
    if(Button(TEXT("Conectar"),130,389,168,42))
    {
        Rooms.Reset();Net->Connect(Server.TrimStartAndEnd());Online=Net->IsReady();Net->Emit(TEXT("list_rooms"),nullptr);
    }
    Text(Online?TEXT("Conectado"):TEXT("Sem conexão"),318,409,17,Online?Sea:Ruby,315);
    if(Joining)
    {
        Field(TEXT("code"),TEXT("Código da mesa"),Code,130,486,545);
        Text(TEXT("Escolha uma mesa pública ou digite o código do convite."),130,608,18,Dim,525);
        if(Button(TEXT("Entrar"),130,663,545,60,1,!Admitting && Online))Enter(false,true);
        Panel(810,150,655,590);
        Text(TEXT("Mesas públicas"),855,203,32,Gold,335,0,1);
        if(Button(TEXT("Atualizar"),1243,181,175,44))Net->Emit(TEXT("list_rooms"),nullptr);
        if(Rooms.IsEmpty())Text(TEXT("Nenhuma mesa disponível neste servidor."),855,310,22,Dim,550);
        for(int I=0;I<6 && Rooms.IsValidIndex(I+RoomStart);I++)
        {
            auto R=Rooms[I+RoomStart]->AsObject();float Y=255+I*62;
            auto Id=Str(R,TEXT("roomId"));
            if(Button(Str(R,TEXT("roomName"))+TEXT("   /   ")+N(Int(R,TEXT("playerCount")))+TEXT(" de 6")+(Flag(R,TEXT("hasPassword"))?TEXT("   ·   senha"):TEXT("")),855,Y,565,49,Code==Id?1:0))Code=Id;
        }
        if(Rooms.Num()>6)
        {
            if(Button(TEXT("Anterior"),855,656,202,42,0,RoomStart>0))RoomStart-=6;
            if(Button(TEXT("Próximas"),1218,656,202,42,0,RoomStart+6<Rooms.Num()))RoomStart+=6;
        }
    }
    else
    {
        Text(TEXT("Objetivo da partida"),130,479,18,Dim);
        if(Button(ObjectiveName(Objective)+TEXT("    ›"),130,504,545,50))Objective=(Objective+1)%5;
        if(Button(Public?TEXT("Pública   ·   visível na lista"):TEXT("Privada   ·   só com código"),130,572,545,50))Public=!Public;
        if(Button(TEXT("Criar mesa"),130,663,545,60,1,!Admitting && Online))Enter(false,false);
    }
    if(Button(TEXT("Voltar"),130,745,545,46))Leave();
}
void ACourtHUD::Lobby()
{
    Panel(88,54,615,790);
    Text(TEXT("Mesa  ")+Game.Room,130,115,41,Ivory,320,0,1);
    if(Button(TEXT("Copiar código"),466,95,190,45))
    {
        FPlatformApplicationMisc::ClipboardCopy(*Game.Room);
    }
    Text(TEXT("PARTICIPANTES    ")+N(Game.Players.Num())+TEXT(" / 6"),130,189,16,Gold,400,0,2);
    for(int I=0;I<Game.Players.Num();I++)
    {
        auto P=Game.Players[I]->AsObject();int Y=230+I*47;
        const auto Id=Str(P,TEXT("id"));
        Text(Str(P,TEXT("displayName"))+(Id==Game.Me?TEXT("  ·  você"):Flag(P,TEXT("isBot"))?TEXT("  ·  IA"):Flag(P,TEXT("isConnected"))?TEXT(""):TEXT("  ·  ausente")),134,Y,21,Ivory,345);
        if(Game.Host && Flag(P,TEXT("isBot")) && Button(TEXT("Remover"),512,Y-18,144,36))
        {
            auto Data=MakeShared<FJsonObject>();Data->SetStringField(TEXT("botPlayerId"),Id);Send(TEXT("remove_bot"),Data);
        }
    }
    Ribbon(130,512,526);
    ObjectiveView(Game.Objective,130,554);
    if(Game.Host)
    {
        if(Button(TEXT("Mudar objetivo"),463,543,193,44))Choose(Game.Objective%4+1);
        if(Button(TEXT("+ Adicionar IA"),130,632,228,56,0,Game.Players.Num()<6))Send(TEXT("add_bot"));
        if(Button(TEXT("Iniciar partida"),377,632,279,56,1,Game.Players.Num()>=2 && Online))Send(TEXT("start_game"));
    }
    else Text(TEXT("Aguardando o anfitrião iniciar a partida."),130,654,21,Sea);
    Text(Online?TEXT("Compartilhe o código com quem usa o mesmo servidor."):TEXT("Reconectando à mesa…"),130,722,18,Dim,525);
    if(Button(TEXT("Sair da mesa"),130,761,526,44))Leave();
}

void ACourtHUD::DrawBoard()
{
    auto Screen=[this](FVector P)
    {
        FVector2D Pt(0,0);
        PlayerOwner->ProjectWorldLocationToScreen(P,Pt);
        return (Pt-FVector2D(X0,Y0))/S;
    };
    const bool Can=Online && Game.MyTurn() && !Waiting && !Table->Busy();
    // Shared geometry for mouse hit testing and hints. Perspective and zoom
    // otherwise produce visible drift near the edge of an angled board.
    auto Outline=[&](int K,FLinearColor Color,float Thick,bool Open)
    {
        auto P=Table->Position(K);
        P.Z+=Open?-4.5:7;
        if(K==Selection)P.Z+=17;
        if(K==Hover)P.Z+=8;
        const float R=Open?33:37;
        for(int I:{-1,1})for(int J:{-1,1})
        {
            const auto A=Screen(P+FVector(I*R,J*R,0));
            const auto B=Screen(P+FVector(I*R,J*R*.4f,0));
            const auto D=Screen(P+FVector(I*R*.4f,J*R,0));
            Line(A.X,A.Y,B.X,B.Y,Color,Thick);Line(A.X,A.Y,D.X,D.Y,Color,Thick);
        }
    };
    FVector O,D;
    bool Hit=Can && !Consume && MX<1224 && MY>84 && MY<820 && PlayerOwner->DeprojectScreenPositionToWorld(MX*S+X0,MY*S+Y0,O,D) && D.Z<-.01;
    int First=Game.Expand()&&Selection<0?Pile:0;
    for(int K=First;K<Pile+3;K++)
    {
        const bool IsPile=K>=Pile;
        const bool Open=Game.Expand() && !IsPile;
        if(IsPile?(!Game.Expand() || !Game.Slots[K].Valid()):Open?!Game.Legal.Contains(K):!Game.CanSwap(K))continue;
        auto P=Table->Position(K);
        if(Hit)
        {
            double Z=Open?1:P.Z+5+(Selection==K?17:0);
            auto Offset=O+D*((Z-O.Z)/D.Z)-P;
            if(FMath::Abs(Offset.Y)<=38 && FMath::Abs(Offset.X)<=38)Hover=K;
        }
        if(!Can) continue;
        if(Open)
        {
            auto Center=Screen(P);
            float R=Hover==K?15.f:10.f;
            FLinearColor Highlight=Hover==K?Ivory:Sea;
            Outline(K,Dark,5,true);Outline(K,Highlight,2.8f,true);
            Box(Center.X-R-3,Center.Y-R-3,2*R+6,2*R+6,Dark);
            Line(Center.X-R*.6f,Center.Y,Center.X+R*.6f,Center.Y,Highlight,3);
            Line(Center.X,Center.Y-R*.6f,Center.X,Center.Y+R*.6f,Highlight,3);
        }
        else if(K==Selection || K==Other || Hover==K || (!IsPile && Adjacent(Selection,K) && Other<0))
        {
            Outline(K,Dark,6,false);Outline(K,K==Selection||K==Other?Gold:Sea,3.3f,false);
        }
    }
    if(Game.Expand())
    {
        for(int I=0;I<3;I++)
        {
            int K=Pile+I;
            if(!Game.Slots[K].Valid())continue;
            auto P=Screen(Table->Position(K));
            float L=FMath::Max(4.f,float(P.X)-156),Y=P.Y-27;
            bool Hot=Can && Over(L,Y,86,64);
            if(Hot)Hover=K;
            Box(L,Y,86,64,Selection==K?Gold:Dark);
            Text(Family(Game.Slots[K].HouseId),L+43,Y+18,16,Selection==K?Dark:Hot?Sea:Ivory,79,1,2);
            Text(N(Game.Hidden[I]+1)+TEXT(" un."),L+43,Y+44,16,Selection==K?Dark:Gold,76,1);
        }
    }
    if(Hit && Click && Hover>=0){Click=false;Select(Hover);}
}
void ACourtHUD::StatusBar()
{
    Box(-W,-H,W*3,H+75,RGB(0x071113,.95f));
    Line(-W,75,W*2,75,Edge,1.5f);
    Text(TEXT("Regicida"),32,36,34,Ivory,225,0,1);
    Text(TEXT("MESA  ")+Game.Room,255,37,16,Gold,165,0,2);
    FString Stage=Game.Expand()?TEXT("I    Expansão    ·    ")+N(Game.Count)+TEXT(" / 36"):
        Game.Intrigue()?TEXT("II    Intriga    ·    rodada ")+N(Int(Game.Data,TEXT("intrigueRound")))+TEXT(" / 3"):
        Game.Finished()?TEXT("Desfecho"):TEXT("IV    Assassinato");
    Text(Stage,750,37,27,Ivory,540,1,1);
    if(Button(Top?TEXT("Perspectiva"):TEXT("Vista aérea"),1090,16,147,43))Top=!Top;
    if(Button(TEXT("Regras"),1249,16,103,43))Modal=EPanel::Rules;
    if(Button(TEXT("Opções"),1364,16,103,43))OpenSettings();
    if(Button(TEXT("Sair"),1479,16,92,43))Modal=EPanel::Leave;
}
void ACourtHUD::PlayView()
{
    StatusBar();
    if(DetailView)return;
    DrawBoard();
    if(Game.Finished() && !Peek){EndView();return;}
    Panel(1230,108,341,684);
    if(Game.Finished())
    {
        Text(TEXT("Partida encerrada"),1253,160,24,Gold,293,0,1);
        if(Button(TEXT("Ver resultado"),1255,220,291,54,1))Peek=false;
        if(Button(TEXT("Menu principal"),1255,295,291,54))Leave();
        return;
    }
    if(!Hidden)Crest(Game.Identity,1243,123,83);
    Text(TEXT("SUA CASA   ·   H"),1333,142,14,Dim,182,0,2);
    Text(Hidden?TEXT("Oculta"):Family(Game.Identity),1333,175,25,Ivory,206,0,1);
    if(Over(1244,124,303,78)&&Click){Hidden=!Hidden;Click=false;}
    Ribbon(1250,224,301);
    ObjectiveView(Game.Objective,1250,262);
    if(Game.Expand() || Game.Intrigue())
    {
        Text(TEXT("ORDEM DOS TURNOS"),1250,349,15,Gold,285,0,2);
        int I=0;
        for(auto& Id:Arr(Game.Data,TEXT("turnOrder")))
        {
            bool Current=Id->AsString()==Game.Turn;
            int Y=389+I*41;
            if(Current){Box(1248,Y-18,300,36,RGB(0x204440));Box(1248,Y-18,4,36,Sea);}
            Text(N(++I),1262,Y,17,Current?Sea:Dim,32,0,2);
            Text(Game.Name(Id->AsString()),1296,Y,19,Current?Ivory:Dim,175,0,Current?2:0);
            for(auto& V:Game.Players)
            {
                auto P=V->AsObject();
                if(Str(P,TEXT("id"))!=Id->AsString())continue;
                FString Tag=Game.Me==Id->AsString()?TEXT("você"):Flag(P,TEXT("isBot"))?TEXT("IA"):Flag(P,TEXT("isAutoPlaying"))?TEXT("IA temp."):Flag(P,TEXT("isConnected"))?TEXT(""):TEXT("offline");
                Text(Tag,1536,Y,15,Sea,60,2);
            }
        }
        Ribbon(1250,635,301);
        Text(TEXT("LINHA DE SUCESSÃO"),1250,675,15,Gold,275,0,2);
        I=0;
        for(int Rank:Game.Rank)Crest(Rank,1248+50*I++,700,48);
        Text(TEXT("Desempate da esquerda para a direita"),1250,767,15,Dim,302);
    }
    else
    {
        int HId=House(Str(Obj(Game.Data,TEXT("coronationResult")),TEXT("rulingHouse")));
        Text(TEXT("REGÊNCIA   ·   ")+Family(HId).ToUpper(),1250,344,17,Gold,295,0,2);
        if(Button(TEXT("Rever pontuação"),1250,371,300,39))Modal=EPanel::Crowning;
        if(Game.Voted)
        {
            Text(TEXT("Voto registrado"),1250,490,24,Sea,293,0,1);
            Text(TEXT("Aguardando os demais votos."),1250,535,18,Dim,294);
        }
        else
        {
            float Y=437;
            auto Option=[&](const FString& Id,const FString& Name){
                if(Button(Name,1250,Y,300,40,Id==Target?1:0))Target=Id;
                Y+=48;
            };
            for(auto& V:Game.Players)
            {
                FString Id=Str(V->AsObject(),TEXT("id"));
                if(Id!=Game.Me)Option(Id,Game.Name(Id));
            }
            if(Flag(Game.Data,TEXT("hasNeutralHouses")))Option(TEXT("neutral"),TEXT("Casa sem jogador"));
            if(Button(TEXT("Confirmar voto"),1250,710,300,54,2,Online && !Waiting && !Target.IsEmpty()))Vote();
        }
    }
    FString Heading=Game.MyTurn()?TEXT("SUA VEZ"):TEXT("VEZ DE ")+Game.Name(Game.Turn).ToUpper();
    FString Hint;
    if(!Online){Heading=TEXT("CONEXÃO INTERROMPIDA");Hint=TEXT("Retomando seu lugar na mesa…");}
    else if(Table->Busy()){Heading=TEXT("MESA");Hint=Game.Count==0?TEXT("Embaralhando os aliados…"):TEXT("Movendo as fichas…");}
    else if(Game.Expand() || Game.Intrigue())
    {
        if(!Game.MyTurn())Hint=TEXT("Observe a jogada sem revelar sua Casa.");
        else if(Game.Expand())Hint=Selection<0?TEXT("Escolha uma pilha à esquerda ou use 1, 2 ou 3."):TEXT("Clique em um dos espaços marcados com +.");
        else Hint=Selection<0?TEXT("Escolha uma ficha clara para trocar."):Other<0?TEXT("Escolha uma vizinha na horizontal ou vertical."):TEXT("Clique na ficha que vai escurecer após a troca.");
    }
    else {Heading=TEXT("VOTO SECRETO"); Hint=Game.Voted?TEXT("Os votos serão revelados juntos."):TEXT("Quem representa a Casa Regente? Escolha o alvo à direita.");}
    Box(-W,825,W*3,H,RGB(0x071113,.96f));Line(-W,825,W*2,825,Edge);
    Text(Heading,50,862,19,Sea,312,0,2);Text(Hint,380,862,22,Ivory,820);
    if(Selection>=0 && Button(TEXT("Cancelar escolha"),1310,842,235,42)){Selection=Other=-1;}
    else if(Selection<0) Text(TEXT("C   Câmera       H   Identidade"),1550,862,16,Dim,320,2,2);
}
void ACourtHUD::EndView()
{
    auto Result=Obj(Game.Data,TEXT("assassinationResult"));
    TArray<FString> Winners;
    for(auto& V:Arr(Result,TEXT("winnerIds")))Winners.Add(Game.Name(V->AsString()));
    Panel(304,124,992,654);
    Text(Flag(Result,TEXT("regentSurvived"))?TEXT("A coroa resistiu"):TEXT("O regente caiu"),800,185,48,Gold,890,1,1);
    Text(Winners.IsEmpty()?TEXT("Vitória da Casa neutra"):TEXT("Vitória de ")+FString::Join(Winners,TEXT(" e ")),800,252,27,Ivory,898,1,2);
    Ribbon(358,296,884);
    Text(TEXT("CASA E PONTOS"),362,332,16,Gold,200,0,2);
    Text(TEXT("REPRESENTANTE"),695,332,16,Gold,217,0,2);
    Text(TEXT("VOTOU EM"),1010,332,16,Gold,240,0,2);
    int I=0;
    for(int HouseId:Game.Rank)
    {
        float Y=380+I++*44;
        Crest(HouseId,357,Y-22,44);
        Text(Family(HouseId),418,Y,21,Ivory,167);
        Text(N(Game.Score(HouseId)),610,Y,21,Gold,57,0,2);
        FString Id;
        for(auto& P:Game.Players)if(House(Str(P->AsObject(),TEXT("house")))==HouseId)Id=Str(P->AsObject(),TEXT("id"));
        Text(Id.IsEmpty()?TEXT("Neutra"):Game.Name(Id),695,Y,21,Game.Me==Id?Sea:Dim,255);
        for(auto& V:Arr(Result,TEXT("votes")))if(Str(V->AsObject(),TEXT("voterId"))==Id)
            Text(Game.Name(Str(V->AsObject(),TEXT("targetPlayerId"))),1010,Y,21,Dim,240);
    }
    if(Button(TEXT("Ver tabuleiro"),365,682,250,54))Peek=true;
    if(Button(TEXT("Menu principal"),675,682,250,54))Leave();
    if(Button(TEXT("Jogar com IA"),985,682,250,54,1)){Leave();Enter(true,false);}
}

void ACourtHUD::ModalView()
{
    Box(-W,-H,W*3,H*3,RGB(0x030808,.7f));
    if(Modal==EPanel::Leave)
    {
        Panel(475,274,650,352);
        Text(TEXT("Deixar a mesa?"),800,356,38,Ivory,560,1,1);
        Text(TEXT("Em uma partida com outras pessoas, a IA assume seu lugar."),800,425,20,Dim,560,1);
        if(Button(TEXT("Continuar"),528,508,248,58,1))Modal=EPanel::None;
        if(Button(TEXT("Sair da mesa"),824,508,248,58,2))Leave();
        return;
    }
    Panel(388,77,824,746);
    if(Modal==EPanel::Rules)
    {
        Text(TEXT("Como jogar"),800,148,44,Gold,700,1,1);
        Text(TEXT("Leve sua Casa ao trono sem revelar sua identidade."),800,212,23,Ivory,739,1,2);
        auto Step=[this](int Y,const TCHAR* Title,const TCHAR* A,const TCHAR* B){
            Text(Title,448,Y,25,Gold,680,0,1); Text(A,448,Y+39,20,Ivory,705);Text(B,448,Y+68,20,Dim,705);
        };
        Step(277,TEXT("I    Expansão"),TEXT("Escolha uma pilha e coloque a ficha em um espaço marcado."),TEXT("Use lados em comum. O tabuleiro cresce até formar 6 × 6."));
        Step(393,TEXT("II    Intriga"),TEXT("Troque duas vizinhas claras. Clique outra vez na que deseja escurecer."),TEXT("Fichas escuras pontuam, mas não se movem. Jogue três rodadas."));
        Step(509,TEXT("III    Coroação"),TEXT("Vence a Casa com mais pontos no objetivo da mesa. Em caso de empate,"),TEXT("contam só as fichas claras e depois a ordem de sucessão."));
        Step(625,TEXT("IV    Assassinato"),TEXT("Aponte quem reina. Bastam 1 voto com 2 ou 3 pessoas e 2 com 4 a 6."),TEXT("Se o regente cair, ganha quem acertou e tem a melhor classificação."));
    }
    else if(Modal==EPanel::Settings)
    {
        SettingsView();
        return;
    }
    else if(Modal==EPanel::Crowning)
    {
        int Winner=House(Str(Obj(Game.Data,TEXT("coronationResult")),TEXT("rulingHouse")));
        Text(TEXT("III    Coroação"),800,145,38,Gold,693,1,1);
        Crest(Winner,742,182,116);
        Text(TEXT("Casa ")+Family(Winner)+TEXT(" no trono"),800,331,33,Ivory,644,1,1);
        auto Order=Game.Rank;
        Order.StableSort([this](int A,int B){return Game.Score(A)!=Game.Score(B)?Game.Score(A)>Game.Score(B):Game.Score(A,true)>Game.Score(B,true);});
        Text(TEXT("CASA"),500,398,15,Gold);Text(TEXT("PONTOS"),880,398,15,Gold,120,1);Text(TEXT("SÓ CLARAS"),1030,398,15,Gold,124,1);
        int I=0;
        for(int Id:Order)
        {
            float Y=437+I++*40;
            Crest(Id,490,Y-20,40);Text(Family(Id),549,Y,21,Ivory);
            Text(N(Game.Score(Id)),880,Y,21,Ivory,80,1);Text(N(Game.Score(Id,true)),1030,Y,21,Dim,80,1);
        }
        Text(Game.Players.Num()<=3?TEXT("Basta um voto para derrubar o regente."):TEXT("Dois votos no mesmo alvo derrubam o regente."),800,696,21,Sea,692,1);
    }
    if(Button(Modal==EPanel::Crowning?TEXT("Ir à votação"):TEXT("Voltar"),573,743,454,51,1)){Modal=EPanel::None;Save();}
}

void ACourtHUD::SettingsView()
{
    static const TCHAR* Profiles[]={TEXT("Leve"),TEXT("Alto"),TEXT("Ultra")};
    auto SizeName=[](FIntPoint Size){return N(Size.X)+TEXT(" × ")+N(Size.Y);};
    if(DisplayDeadline>0)
    {
        Text(TEXT("Manter estas opções?"),800,250,39,Gold,700,1,1);
        Text((Draft.Fullscreen?FString(TEXT("Tela cheia")):FString(TEXT("Janela")))+TEXT("    ·    ")+
             SizeName(Draft.Size)+TEXT("    ·    ")+Profiles[Draft.Quality],800,333,26,Ivory,700,1,2);
        Ribbon(450,391,700);
        const int32 Seconds=FMath::Max(0,FMath::CeilToInt(DisplayDeadline-FPlatformTime::Seconds()));
        Text(TEXT("As opções anteriores voltam em ")+N(Seconds)+TEXT(" s."),800,448,23,Sea,690,1);
        Text(TEXT("Esc para restaurar    ·    Enter para confirmar"),800,500,19,Dim,690,1);
        if(Button(TEXT("Restaurar"),450,582,330,57))DisplayAction=EDisplayAction::Restore;
        if(Button(TEXT("Manter e salvar"),820,582,330,57,1))DisplayAction=EDisplayAction::Keep;
        return;
    }
    Text(TEXT("Opções"),800,131,39,Gold,688,1,1);
    if(Button(TEXT("Vídeo"),450,178,342,44,VideoTab?1:0))VideoTab=true;
    if(Button(TEXT("Mesa e som"),808,178,342,44,VideoTab?0:1))VideoTab=false;
    if(!VideoTab)
    {
        auto Switch=[this](const FString& Title,const FString& Label,int Y){
            Text(Title,449,Y,21,Ivory,316,0,2);return Button(Label,801,Y-21,349,42);
        };
        if(Switch(TEXT("Mapa da mesa"),Night?TEXT("Mar das Estrelas"):TEXT("Costa do Reino"),272)){Night=!Night;Table->SetNight(Night);}
        if(Switch(TEXT("Câmera"),Top?TEXT("Vista aérea"):TEXT("Perspectiva"),328))Top=!Top;
        if(Switch(TEXT("Animações"),MutedMotion?TEXT("Reduzidas"):TEXT("Completas"),384))MutedMotion=!MutedMotion;
        if(Switch(TEXT("Música"),Music?TEXT("Ligada"):TEXT("Desligada"),440)){Music=!Music;Audio.SetMusic(Music);}
        if(Switch(TEXT("Efeitos sonoros"),Effects?TEXT("Ligados"):TEXT("Desligados"),496)){Effects=!Effects;Audio.SetEffects(Effects);}
        Ribbon(450,544,700);
        if(Switch(TEXT("Adversários na partida rápida"),N(Bots)+TEXT("   ·   IA"),588))Bots=Bots%5+1;
        if(Switch(TEXT("Objetivo na partida rápida"),ObjectiveName(Objective),644))Objective=(Objective+1)%5;
        Text(TEXT("A roda do mouse aproxima a mesa. O clique direito cancela a seleção."),800,701,18,Dim,689,1);
        if(Button(TEXT("Voltar"),573,743,454,51,1)){Modal=EPanel::None;Save();}
        return;
    }

    Text(TEXT("Modo de exibição"),450,281,21,Ivory,254,0,2);
    for(int32 I=0;I<2;++I)
    {
        const bool Full=I==0;
        if(Button(Full?TEXT("Tela cheia"):TEXT("Janela"),710+226*I,259,214,44,Draft.Fullscreen==Full?1:0)
            && Full!=Draft.Fullscreen)
        {
            Draft.Fullscreen=Full;
            const auto Sizes=AvailableSizes(Full);
            if(!Sizes.Contains(Draft.Size))Draft.Size=Sizes.Last();
        }
    }
    Text(Draft.Fullscreen?TEXT("Resolução 3D"):TEXT("Tamanho da janela"),450,355,21,Ivory,254,0,2);
    const auto Sizes=AvailableSizes(Draft.Fullscreen);
    int32 Index=Sizes.IndexOfByKey(Draft.Size);
    if(Button(TEXT("‹"),710,332,60,46))Index=(Index+Sizes.Num()-1)%Sizes.Num();
    if(Button(TEXT("›"),1090,332,60,46))Index=(Index+1)%Sizes.Num();
    if(Sizes.IsValidIndex(Index))Draft.Size=Sizes[Index];
    const bool Native=Draft.Fullscreen && Draft.Size==Desktop;
    Text(SizeName(Draft.Size)+(Native?TEXT("   ·   Nativa"):TEXT("")),930,355,22,Native?Sea:Ivory,296,1,2);
    Text(Draft.Fullscreen?TEXT("A interface permanece em ")+SizeName(Desktop)+TEXT(". Só a cena 3D muda de resolução."):
        TEXT("A janela precisa caber no monitor com espaço para a barra de título."),800,411,18,Dim,700,1);
    Ribbon(450,447,700);

    Text(TEXT("Qualidade gráfica"),450,497,21,Ivory,247,0,2);
    for(int32 I=0;I<3;++I)
        if(Button(Profiles[I],710+150*I,475,140,44,Draft.Quality==I?1:0))Draft.Quality=I;
    Text(TEXT("Sombras por ray tracing"),450,568,21,Ivory,348,0,2);
    const bool Available=Table->RayTracingAvailable();
    if(Button(!Available?TEXT("Indisponíveis"):Draft.RayShadows?TEXT("Ligadas"):TEXT("Desligadas"),
               856,546,294,44,0,Available))Draft.RayShadows=!Draft.RayShadows;

    const bool Changed=Display.Quality!=Draft.Quality || Display.Size!=Draft.Size ||
                       Display.Fullscreen!=Draft.Fullscreen || Display.RayShadows!=Draft.RayShadows;
    Ribbon(450,622,700);
    Text(TEXT("Em uso    ·    ")+SizeName(Display.Size)+TEXT("    ·    ")+Profiles[Display.Quality]+
         TEXT("    ·    limite de 60 FPS"),800,656,18,Sea,697,1,2);
    Text(Changed?TEXT("Você terá 15 segundos para confirmar as mudanças."):
         TEXT("Use as setas para escolher outra resolução."),800,699,18,Dim,700,1);
    if(Button(TEXT("Voltar"),450,743,330,51)){Modal=EPanel::None;Save();}
    if(Button(TEXT("Aplicar"),820,743,330,51,1,Changed))DisplayAction=EDisplayAction::Preview;
}
