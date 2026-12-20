#include "CourtProps.h"

#include "Components/PointLightComponent.h"
#include "GameFramework/Actor.h"
#include "Materials/MaterialInterface.h"
#include "ProceduralMeshComponent.h"
#include <initializer_list>

namespace CourtGeometry
{
constexpr double Tau = 2.0 * UE_DOUBLE_PI;
constexpr double TableZ = -20.0;
const FVector Up = FVector::UpVector;

const FLinearColor Brass(0.60f, 0.295f, 0.085f);
const FLinearColor Gold(0.96f, 0.565f, 0.148f);
const FLinearColor Edge(1.f, 0.758f, 0.32f);
const FLinearColor Bronze(0.208f, 0.079f, 0.021f);
const FLinearColor Pearl(0.94f, 0.84f, 0.68f);
const FLinearColor Ruby(0.53f, 0.006f, 0.036f);
const FLinearColor Velvet(0.19f, 0.006f, 0.022f);

FLinearColor Tone(FLinearColor Color, double Scale)
{
    Color *= static_cast<float>(Scale);
    Color.A = 1.f;
    return Color;
}

FVector Radial(double Angle)
{
    return FVector(FMath::Cos(Angle), FMath::Sin(Angle), 0.);
}

struct FSurface
{
    TArray<FVector> P;
    TArray<int32> Indices;
    TArray<FVector> Normals;
    TArray<FVector2D> UV;
    TArray<FLinearColor> Color;
    TArray<FProcMeshTangent> Tangents;

    int32 Vertex(FVector Position, FVector Normal, FLinearColor Tint, double U, double V)
    {
        Normal.Normalize();
        Normals.Add(Normal);
        Color.Add(Tint);
        UV.Emplace(U, V);
        const FVector Axis = FMath::Abs(Normal.Z) < 0.98 ? Up : FVector::RightVector;
        Tangents.Emplace((Axis ^ Normal).GetSafeNormal(), false);
        return P.Add(Position);
    }

    // Keep clockwise winding, including mirrored scrolls and the inner lip
    // of a turned object. Ignore coincident vertices at the poles.
    void Tri(int32 A, int32 B, int32 C)
    {
        const FVector N = (P[C] - P[A]) ^ (P[B] - P[A]);
        if (N.SizeSquared() < 1.e-12) return;
        if ((N | (Normals[A] + Normals[B] + Normals[C])) < 0.) Swap(B, C);
        Indices.Add(A);
        Indices.Add(B);
        Indices.Add(C);
    }

    void Quad(int32 A, int32 B, int32 C, int32 D)
    {
        Tri(A, B, C);
        Tri(A, C, D);
    }

    // Connect the last two rings of a parametric surface.
    void Join(int32 Sides)
    {
        const int32 Row = Sides + 1;
        const int32 Base = P.Num() - 2 * Row;
        for (int32 I = Base; I < Base + Sides; ++I)
            Quad(I, I + 1, I + 1 + Row, I + Row);
    }

    void Submit(UProceduralMeshComponent* Mesh, int32 Section, UMaterialInterface* Material) const
    {
        if (Indices.IsEmpty()) return;
        const TArray<FVector2D> Empty;
        Mesh->CreateMeshSection_LinearColor(Section, P, Indices, Normals, UV, Empty, Empty, Empty,
                                            Color, Tangents, false, false);
        Mesh->SetMaterial(Section, Material);
    }
};

UProceduralMeshComponent* MakeMesh(AActor* Owner, const FVector& Location)
{
    UProceduralMeshComponent* Mesh = NewObject<UProceduralMeshComponent>(Owner);
    Mesh->SetMobility(EComponentMobility::Movable);
    Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Mesh->SetGenerateOverlapEvents(false);
    Mesh->SetCanEverAffectNavigation(false);
    Mesh->SetupAttachment(Owner->GetRootComponent());
    Mesh->SetAbsolute(true, true, true);
    Mesh->SetWorldLocation(Location);
    Mesh->RegisterComponent();
    return Mesh;
}

// Turn a radius/height profile around Z. Each segment gets its own normals,
// retaining crisp bevels while smoothing the circumference.
void Turn(FSurface& S, FVector Center, FLinearColor Color, int32 Sides,
          std::initializer_list<FVector2D> Profile)
{
    FVector2D A = *Profile.begin();
    for (auto It = Profile.begin() + 1; It != Profile.end(); ++It)
    {
        const FVector2D B = *It;
        const FVector2D Delta = (B - A).GetSafeNormal();
        const double Shade = 0.88 - 0.12 * Delta.X;
        for (int32 J = 0; J <= 1; ++J)
        {
            const FVector2D V = J == 0 ? A : B;
            for (int32 I = 0; I <= Sides; ++I)
            {
                const double U = static_cast<double>(I) / Sides;
                const FVector Out = Radial(U * Tau);
                S.Vertex(Center + Out * V.X + Up * V.Y, Out * Delta.Y - Up * Delta.X,
                         Tone(Color, Shade), U, V.Y / 24.);
            }
        }
        S.Join(Sides);
        A = B;
    }
}

void Bead(FSurface& S, FVector Center, double Radius, FLinearColor Color, int32 Sides = 8)
{
    const int32 Steps = Sides / 2 + 1;
    for (int32 J = 0; J <= Steps; ++J)
    {
        const double V = static_cast<double>(J) / Steps;
        const double Phi = (V - 0.5) * UE_DOUBLE_PI;
        for (int32 I = 0; I <= Sides; ++I)
        {
            const double U = static_cast<double>(I) / Sides;
            const FVector N = Radial(U * Tau) * FMath::Cos(Phi) + Up * FMath::Sin(Phi);
            S.Vertex(Center + N * Radius, N, Tone(Color, 0.82 + N.Z * 0.18), U, V);
        }
        if (J > 0) S.Join(Sides);
    }
}

// Sweep a round wire along a curve in a plane. Binormal is perpendicular
// to that plane. A taper lets the ends of the filigree curl into a point.
template<class TCurve>
void Wire(FSurface& S, FLinearColor Color, FVector Binormal, double Radius,
          int32 Steps, TCurve Curve, double Taper = 1., int32 Sides = 6)
{
    for (int32 I = 0; I <= Steps; ++I)
    {
        const double T = static_cast<double>(I) / Steps;
        const FVector P = Curve(T);
        const FVector Tangent = (Curve(FMath::Min(1., T + 0.001)) - Curve(FMath::Max(0., T - 0.001))).GetSafeNormal();
        const FVector Side = (Tangent ^ Binormal).GetSafeNormal();
        const FVector Axis = Side ^ Tangent;
        for (int32 J = 0; J <= Sides; ++J)
        {
            const double V = static_cast<double>(J) / Sides;
            const FVector Normal = Axis * FMath::Cos(Tau * V) + Side * FMath::Sin(Tau * V);
            S.Vertex(P + Normal * (Radius * FMath::Lerp(1., Taper, T)), Normal, Color, T, V);
        }
        if (I > 0) S.Join(Sides);
    }
}

void Ring(FSurface& S, FVector Center, double Radius, double TubeRadius, FLinearColor Color, int32 Steps)
{
    Wire(S, Color, Up, TubeRadius, Steps, [=](double T) { return Center + Radial(T * Tau) * Radius; });
}

// A cut gemstone in a bezel. Normals are split across facets, including the
// star facets around the table, so highlights travel as the crown rotates.
void Jewel(FSurface& Metal, FSurface& Stones, FVector Center, FVector Axis,
           FVector Right, double Width, double Height, FLinearColor Color)
{
    const FVector Vertical = Axis ^ Right;
    auto Point = [=](double Angle, double Size, double Depth)
    {
        return Center + Axis * Depth + Right * (FMath::Cos(Angle) * Width * Size)
                      + Vertical * (FMath::Sin(Angle) * Height * Size);
    };
    const double Rise = Width * 0.54;
    Wire(Metal, Brass, Axis, Width * 0.21, 24, [=](double T) { return Point(T * Tau, 1.07, -0.35); });
    Wire(Metal, Edge, Axis, Width * 0.095, 24, [=](double T) { return Point(T * Tau, 1.04, 0.48); });
    auto Facet = [&](FVector A, FVector B, FVector C, FLinearColor Tint)
    {
        const FVector N = ((B - A) ^ (C - A)).GetSafeNormal();
        const int32 K = Stones.Vertex(A, N, Tint, 0., 0.);
        Stones.Vertex(B, N, Tint, 1., 0.);
        Stones.Vertex(C, N, Tint, 0.5, 1.);
        Stones.Tri(K, K + 1, K + 2);
    };
    constexpr int32 Cuts = 8;
    for (int32 I = 0; I < Cuts; ++I)
    {
        const double Angle = Tau * I / Cuts;
        const double Next = Tau * (I + 1) / Cuts;
        const FVector A = Point(Angle, 1., 0.);
        const FVector B = Point((Angle + Next) * 0.5, 1., 0.);
        const FVector C = Point(Next, 1., 0.);
        const FVector D = Point(Angle, 0.52, Rise);
        const FVector E = Point(Next, 0.52, Rise);
        const double Reflection = 0.87 + 0.33 * FMath::Sin(Angle + 0.7);
        Facet(A, B, D, Tone(Color, Reflection * .58));
        Facet(B, E, D, I == 2 ? FMath::Lerp(Color, Pearl, .48f) : Tone(Color, Reflection * 1.65));
        Facet(B, C, E, Tone(Color, Reflection));
        Facet(D, E, Center + Axis * Rise, Tone(Color, .85 + .18 * (I % 2)));
        if (I % 2 && Width >= 5.)
            Bead(Metal, Point(Angle, .95, Width * .13), Width * .136, Edge, 6);
    }
}

void CrownCap(FSurface& Fabric, FSurface& Metal)
{
    // Eight padded velvet lobes with raised gold ribs over the seams.
    constexpr int32 Sections = 96;
    constexpr int32 Rows = 18;
    auto Dome = [](double A, double Phi)
    {
        const double Fold = FMath::Square(FMath::Sin(4. * A));
        const double Bulge = Fold * (6. - 1.65 * FMath::Cos(16. * A + 1.8 * Phi));
        return Radial(A) * ((61. + Bulge) * FMath::Cos(Phi))
             + Up * (23. + (53. + Bulge * FMath::Cos(Phi)) * FMath::Sin(Phi));
    };
    for (int32 J = 0; J <= Rows; ++J)
    {
        const double V = static_cast<double>(J) / Rows;
        const double Phi = V * UE_DOUBLE_PI * 0.5;
        for (int32 I = 0; I <= Sections; ++I)
        {
            const double U = static_cast<double>(I) / Sections;
            const double A = U * Tau;
            const FVector Circum = Dome(A + .001, Phi) - Dome(A - .001, Phi);
            const FVector Slope = Dome(A, Phi + .001) - Dome(A, Phi - .001);
            const FVector Normal = J == Rows ? Up : (Circum ^ Slope).GetSafeNormal();
            const double Satin = 0.41 + 0.77 * FMath::Square(FMath::Sin(4. * A));
            Fabric.Vertex(Dome(A, Phi), Normal, Tone(Velvet, Satin * (.68 + .32 * FMath::Sin(Phi * 2.))), U, V);
        }
        if (J > 0) Fabric.Join(Sections);
    }
    for (int32 I = 0; I < 8; ++I)
    {
        const FVector D = Radial(I * Tau / 8.);
        auto Rib = [=](double T)
        {
            const double Phi = T * UE_DOUBLE_PI * 0.5;
            return D * (63. * FMath::Cos(Phi)) + Up * (23. + 55. * FMath::Sin(Phi));
        };
        Wire(Metal, Brass, Up ^ D, 2.5, 18, Rib);
        Wire(Metal, Edge, Up ^ D, .82, 18, [=](double T) { return Rib(T) * 1.034; });
        for (int32 J = 2; J <= 6; ++J)
            Bead(Metal, Rib(J / 8.) * 1.033, 1.32, Gold, 6);
    }
    Turn(Metal, FVector::ZeroVector, Brass, 32, {{0, 75}, {15, 76}, {17, 79}, {13, 80}, {11, 84}, {0, 84}});
    Ring(Metal, Up * 79., 16.4, 1., Edge, 32);
    for (int32 J = 0; J < 16; ++J)
        Bead(Metal, Radial(J * Tau / 16.) * 13.7 + Up * 81., 1.6, Gold, 8);
    Jewel(Metal, Fabric, Up * 84., Up, FVector::ForwardVector, 9.4, 9.4, Ruby);
}

void BuildCrown(FSurface& Fabric, FSurface& Metal)
{
    CrownCap(Fabric, Metal);
    const FVector O = FVector::ZeroVector;
    Turn(Metal, O, Gold, 96, {{59, 0}, {69, 0}, {71, 1.5}, {71, 3.5}, {67, 5}, {66.5, 9},
                              {67, 21}, {71, 24}, {71, 27}, {69, 29}, {60, 28}, {59, 0}});
    Turn(Metal, O, Bronze, 96, {{67, 8.5}, {67.5, 21.5}});
    Ring(Metal, Up * 3., 71., .72, Edge, 96);
    for (double Z : {7., 22.}) Ring(Metal, Up * Z, 68., 1.2, Edge, 96);
    for (int32 I = 0; I < 64; ++I)
    {
        const FVector D = Radial(I * Tau / 64.);
        Bead(Fabric, D * 70. + Up * 26., 2.25, Pearl, 8);
        if (I % 4 != 0) Bead(Metal, D * 68. + Up * 15., 1.95, Gold, 6);
    }

    for (int32 I = 0; I < 8; ++I)
    {
        const FVector D = Radial(I * Tau / 8.);
        const FVector Right = Up ^ D;
        const FVector Mid = Radial((I + 0.5) * Tau / 8.);
        Jewel(Metal, Fabric, D * 69. + Up * 15., D, Right, 7.2, 5.6, Ruby);
        Jewel(Metal, Fabric, Mid * 69. + Up * 15., Mid, Up ^ Mid, 4.6, 4.6, Pearl);

        // An open lily, rising from the band. The outer scrolls frame a
        // pointed centre leaf and leave the red velvet visible between them.
        auto Local = [=](double X, double Z, double Depth = 0.)
        {
            return D * (66. + 0.125 * (Z - 27.) + Depth) + Right * X + Up * Z;
        };
        Wire(Metal, Gold, Right, 4., 3, [=](double T){ return Local(0., 26. + T * 72.); }, 0.4, 8);
        for (double Sign : {-1., 1.})
        {
            Wire(Metal, Gold, D, 3., 12, [=](double T)
            {
                return Local(Sign * 10. * FMath::Sin(UE_DOUBLE_PI * T), 49. + T * 48.);
            }, 0.5, 8);
            Wire(Metal, Gold, D, 2.9, 16, [=](double T)
            {
                const double A = T * Tau * 0.89;
                const double R = 12. - 8.5 * T;
                return Local(Sign * (14. - R * FMath::Cos(A)), 49. + R * FMath::Sin(A));
            }, 0.34);
            Wire(Metal, Edge, D, 2.7, 10, [=](double T)
            {
                return Local(Sign * (4. + 15. * T), 49. - 21. * (2. * T - T * T));
            }, 0.6);
        }
        Bead(Metal, Local(0., 47.), 7.5, Brass);
        Jewel(Metal, Fabric, Local(0., 47., 6.), D, Right, 5., 5.5, Ruby);
        Jewel(Metal, Fabric, Local(0., 71., 2.9), D, Right, 5.5, 12., Ruby);
        Bead(Metal, Local(0., 97.), 3.5, Brass);
        Ring(Metal, Local(0., 98.5), 3.52, .97, Edge, 12);
        Bead(Fabric, Local(0., 103.), 5., Pearl, 12);
        // Shorter points between the lilies.
        Wire(Metal, Edge, Up ^ Mid, 5.5, 2, [=](double T)
        {
            return Mid * (65. + 5. * T) + Up * (27. + T * 42.);
        }, 0.18, 8);
        for (double Sign : {-1., 1.})
            Wire(Metal, Gold, Mid, 1.67, 8, [=](double T)
            {
                return Mid * (66. + 4. * T) + Up * (32. + T * 34.)
                     + (Up ^ Mid) * (Sign * 6.7 * FMath::Sin(UE_DOUBLE_PI * T));
            }, .54);
        Ring(Metal, Mid * 70. + Up * 66.7, 2.46, .92, Brass, 12);
        Bead(Fabric, Mid * 70. + Up * 70., 3.7, Pearl);
    }
}

// Fluted column, turned foot and contrasting bands of polished brass.
void CandleStand(FSurface& Metal, FVector Base, double Height)
{
    const FLinearColor Aged(.337f, .135f, .044f);
    Turn(Metal, Base, Aged, 40, {{0, 0}, {28, 0}, {29.2, 2}, {28, 4}, {24, 5}, {24, 7},
                                {25, 8}, {15, 11}, {10, 14}, {6.4, 18}, {5., Height - 13},
                                {8, Height - 11}, {8, Height - 8}, {6, Height - 6}});
    Ring(Metal, Base + Up * 3., 28.45, .86, Gold, 40);
    Ring(Metal, Base + Up * 7.6, 24.34, .74, Gold, 40);
    Ring(Metal, Base + Up * 16., 8.6, 1.16, Brass, 24);
    for (int32 I = 0; I < 12; ++I)
    {
        const FVector D = Radial(I * Tau / 12.);
        Wire(Metal, Brass, Up ^ D, .86, 1, [=](double T)
        {
            return Base + D * (6.5 - 1.5 * T) + Up * FMath::Lerp(17., Height - 12., T);
        }, .66);
        Bead(Metal, Base + D * 23.7 + Up * 5.6, 1.37, Brass, 6);
    }
    const FVector Knob = Base + Up * (.47 * Height + 4.);
    Bead(Metal, Knob, 8.63, Brass, 16);
    Ring(Metal, Knob, 8.5, 1.1, Gold, 24);
}

void CandleArm(FSurface& Metal, FVector Base, FVector Span)
{
    const FVector Across = Span.GetSafeNormal();
    const FVector Side = Up ^ Across;
    auto Arch = [=](double T)
    {
        const double Angle = T * UE_DOUBLE_PI;
        return Base + Span * (.5 - .5 * FMath::Cos(Angle))
                    + Up * (44. - 5. * T - 23. * FMath::Sin(Angle));
    };
    Wire(Metal, Brass, Side, 3.94, 28, Arch, .74, 10);
    for (double Sign : {-1., 1.})
    {
        Wire(Metal, Gold, Side, .83, 24, [=](double T)
        {
            return Arch(T) + Side * (Sign * (3.78 - T));
        });
    }
    // Cast scroll rising from the bottom of each arm.
    Wire(Metal, Brass, Side, 2.67, 28, [=](double T)
    {
        const double Angle = T * Tau * 1.21;
        const double R = 12.8 - 9.4 * T;
        return Arch(.5) + Across * (R * FMath::Sin(Angle)) + Up * (12.8 - R * FMath::Cos(Angle));
    }, .46, 8);
    Turn(Metal, Base + Span, Brass, 16, {{0., 35.}, {5., 37.}, {5.8, 40.}, {5., 43.}});
}

FVector CandleCup(FSurface& Matte, FSurface& Metal, FVector Cup, double Length, double Phase)
{
    Turn(Metal, Cup, Brass, 40, {{5, -10}, {7, -8}, {13, -5}, {18, -1}, {18, 1},
                                 {16, 1}, {13, -2}, {8, -3}});
    Ring(Metal, Cup + Up, 17.7, .92, Gold, 40);
    Ring(Metal, Cup - Up * 7., 8.85, .84, Gold, 28);
    Turn(Metal, Cup, Bronze, 28, {{9, -3}, {12, -2}, {11, 3}, {12, 6}, {9, 7}, {8, 5}});
    Ring(Metal, Cup + Up * 5., 11.5, .84, Brass, 28);

    const FLinearColor Wax(.635f, .467f, .257f);
    const FLinearColor Warm(.785f, .473f, .134f);
    const FVector Tip = Cup + Up * Length;
    auto LipHeight = [=](double A)
    {
        return 1.82 * FMath::Sin(3. * A + Phase) + 1.06 * FMath::Cos(7. * A + Phase);
    };
    // Blend a warm rim into the cooler wax and turn it inwards to the pool.
    constexpr int32 Sides = 48;
    for (int32 J = 0; J < 7; ++J)
    {
        for (int32 I = 0; I <= Sides; ++I)
        {
            const double U = static_cast<double>(I) / Sides;
            const double A = Tau * U;
            const FVector Out = Radial(A);
            const double H = LipHeight(A);
            const double Grain = .15 * FMath::Sin(11. * A + Phase) + .13 * FMath::Cos(5. * A + Phase);
            const FVector2D Profile[] = {{9., 0.}, {9. + Grain, Length - 13.}, {9.12 + Grain, Length - 4.},
                                         {9.2 + Grain, Length + H - .75}, {8.4, Length + H},
                                         {6.9, Length + H - .38}, {4.9, Length - 3.8}};
            const FVector Normal = J < 3 ? Out : Out * (4. - J) + Up * (J == 4 ? 1. : .68);
            const FLinearColor Tint = J > 2 ? Warm : Tone(Wax, J == 0 ? .47 : .94 + Grain * .14);
            Matte.Vertex(Cup + Out * Profile[J].X + Up * Profile[J].Y, Normal, Tint, U, J / 6.);
        }
        if (J > 0) Matte.Join(Sides);
    }
    for (int32 I = 0; I < 7; ++I)
    {
        const double A = I * Tau / 7. + Phase + .21 * FMath::Sin(4. * I);
        const double H = LipHeight(A) - 2.;
        const double Drop = FMath::Min(Length + H - 8., 5. + 22. * FMath::Square(FMath::Sin(I * 1.9 + Phase)));
        const double R = 1.45 + .38 * FMath::Sin(2. * I + Phase);
        auto Drip = [=](double T)
        {
            return Tip + Radial(A + .072 * FMath::Sin(6. * T)) * 8.72 + Up * (H - T * Drop);
        };
        Wire(Matte, Tone(Wax, 1.1), Radial(A), R, 7, Drip, .48, 8);
        Bead(Matte, Drip(1.), R * .84, Wax, 8);
    }
    Turn(Matte, Tip, Warm, 28, {{5., -3.8}, {0, -3.8}});
    Wire(Matte, FLinearColor(.026f, .011f, .002f), FVector::ForwardVector, .62, 4, [=](double T)
    {
        return Tip + FVector(0., -1.3 * T * T, -4. + T * 7.8);
    }, .68);
    return Tip + Up * 1.05;
}

void FlameShape(FSurface& S)
{
    // The blue base sits just above the charred wick. The yellow mantle
    // broadens and bends before tapering into a fine, darker orange tongue.
    struct FSection { double Height; double Radius; FLinearColor Tint; };
    const FSection Profile[] = {
        {0.0, 0.0, {.014f, .032f, .105f}},
        {0.8, 1.6, {.029f, .062f, .155f}},
        {1.9, 2.54, {.224f, .062f, .018f}},
        {3.7, 3.28, {.60f, .237f, .026f}},
        {6.1, 3.6, {.80f, .496f, .173f}},
        {8.8, 3.23, {.72f, .359f, .052f}},
        {11.3, 2.52, {.57f, .195f, .012f}},
        {14.8, 1.67, {.54f, .148f, .009f}},
        {17.2, 1.16, {.47f, .107f, .009f}},
        {20., .51, {.34f, .075f, .005f}},
        {23., 0., {.19f, .035f, .004f}}
    };
    constexpr int32 Sides = 16;
    bool First = true;
    for (const FSection& Row : Profile)
    {
        const double T = Row.Height / 23.;
        const FVector Center(.8 * FMath::Sin(T * Tau), 3.5 * T * T * T - .53, Row.Height);
        for (int32 I = 0; I <= Sides; ++I)
        {
            const double U = static_cast<double>(I) / Sides;
            const FVector D = Radial(U * Tau);
            const double Waver = .08 * FMath::Sin(2. * Tau * U + 5. * T);
            S.Vertex(Center + D * (Row.Radius * (1. + Waver)), D + Up * (T - .22),
                     Tone(Row.Tint, .86 + Waver), U, T);
        }
        if (!First) S.Join(Sides);
        First = false;
    }
}

// A relief stamp repeated on the coins and the sealing wax.
void Stamp(FSurface& S, FVector Center, double Radius, FLinearColor Color)
{
    Ring(S, Center, Radius, 0.055 * Radius, Color, 24);
    const FVector2D Points[] = {{-.55,-.38},{-.72,.42},{-.30,.10},{0.,.65},{.30,.10},{.72,.42},{.55,-.38}};
    auto At = [=](const FVector2D& P) { return Center + FVector(P.Y * Radius, P.X * Radius, .06); };
    for (int32 I = 0; I < 6; ++I)
    {
        const int32 B = S.Vertex(At(Points[I]), Up, Color, 0., 0.);
        S.Vertex(At(Points[I + 1]), Up, Color, 1., 0.);
        S.Vertex(At(FVector2D(0., -.38)), Up, Color, .5, 1.);
        S.Tri(B, B + 1, B + 2);
    }
    Wire(S, Color, Up, Radius * .09, 1, [=](double T) { return At(FVector2D(T - .5, -.55)); });
}

void Coins(FSurface& S, FVector Base, int32 Count)
{
    for (int32 I = 0; I < Count; ++I)
    {
        const FVector Center = Base + FVector(1.6 * FMath::Sin(1.7 * I), 1.9 * FMath::Cos(2.2 * I), 3. * I);
        Turn(S, Center, I % 2 ? Brass : Gold, 24, {{13.6, 0}, {14.3, 0.65}, {14.3, 2.5}, {13.6, 3.},
                                                    {12., 3.}, {11., 2.5}, {0., 2.5}});
        if (I == Count - 1) Stamp(S, Center + Up * 2.55, 9.65, Edge);
    }
}

void Letter(FSurface& Matte, FSurface& Metal, FVector Center)
{
    const FVector Across = Radial(1.33);
    const FVector Along = Across ^ Up;
    auto Paper = [=](double X, double Y, double Z)
    {
        return Center + X * Along + Y * Across + Z * Up;
    };
    const FLinearColor Parchment(.665f, .439f, .219f);
    const FLinearColor Ink(.176f, .048f, .016f);
    const FLinearColor SealingWax(.426f, .013f, .018f);

    Turn(Matte, Paper(0, 0, 12), SealingWax, 28, {{16., -2.5}, {17., -0.5}, {15., 1.5}, {11., 1.0}, {0., 1.}});
    Stamp(Metal, Paper(0, 0, 13.1), 10., Gold);
    // Convex folded flap and darker fold edges, stitched square corners.
    const FVector2D Corners[] = {{-58., -89.}, {-58., 89.}, {58., 89.}, {58., -89.}};
    for (int32 I = 0; I < 4; ++I)
    {
        const FVector2D A = Corners[I];
        const FVector2D B = Corners[(I + 1) % 4];
        const FVector Start = Paper(A.X, A.Y, 4.);
        const FVector End = Paper(B.X, B.Y, 4.);
        const FVector Normal = Up ^ (End - Start);
        const int32 K = Matte.Vertex(Start, Normal, Tone(Parchment, .7), 0., 1.);
        Matte.Vertex(End, Normal, Tone(Parchment, .7), 1., 1.);
        Matte.Vertex(End - 4. * Up, Normal, Tone(Parchment, .45), 1., 0.);
        Matte.Vertex(Start - 4. * Up, Normal, Tone(Parchment, .45), 0., 0.);
        Matte.Quad(K, K + 1, K + 2, K + 3);
        const FLinearColor Face = Tone(Parchment, I == 2 ? 1.17 : I == 0 ? 1. : 0.83);
        const int32 H = Matte.Vertex(Start, Up, Face, 0., 0.);
        Matte.Vertex(End, Up, Face, 1., 0.);
        Matte.Vertex(Paper(0., 0., 9.), Up, Face, .5, 1.);
        Matte.Tri(H, H + 1, H + 2);
        Wire(Matte, Tone(Ink, 1.45), Up, .52, 1, [=](double T)
        {
            return FMath::Lerp(Start, Paper(0., 0., 9.), T);
        });
        Wire(Matte, Ink, Up, .53, 1, [=](double T)
        {
            return Paper(FMath::Lerp(A.X, B.X, T) * .88, FMath::Lerp(A.Y, B.Y, T) * .92, 4.8);
        });
    }
    for (double Sign : {-1., 1.})
    {
        Wire(Matte, Velvet, Up, 1.65, 6, [=](double T)
        {
            return Paper(0., Sign * 90. * T, 9.7 - 5. * T);
        });
        Wire(Matte, SealingWax, Up, 2.75, 7, [=](double T)
        {
            return Paper(-44. * T, Sign * (6. + T * (10. + 4. * FMath::Sin(5. * T))), 10.05 - 4. * T);
        });
    }

    // Raven feather. Separate vanes change colour across the rachis.
    auto Spine = [=](double T)
    {
        return Paper(-66. + 144. * T, 37. + 88. * T - 19. * T * T, 12. + 5. * T + 5. * T * T);
    };
    const FLinearColor Feather(.026f, .062f, .081f);
    const FVector Side = (Up ^ (Spine(1.) - Spine(0.))).GetSafeNormal();
    for (double Sign : {-1., 1.})
    {
        constexpr int32 Vanes = 36;
        for (int32 I = 0; I < Vanes; ++I)
        {
            auto Vane = [=](double T)
            {
                const double Size = 22. * FMath::Pow(FMath::Max(0., FMath::Sin(T * UE_DOUBLE_PI)), .72);
                const double Split = I % 11 == 5 ? .68 : 1.;
                return Spine(.27 + .73 * T) + Size * (Sign * Side * Split + Along * .43 - Up * .18);
            };
            const double A = static_cast<double>(I) / Vanes;
            const double B = (I + 1.) / Vanes;
            const FLinearColor Hue = Tone(Feather, (Sign < 0 ? .73 : 1.13) + .18 * (I % 3));
            const int32 K = Matte.Vertex(Spine(.27 + A * .73), Up, Hue, A, 0.);
            Matte.Vertex(Vane(A), Up, Tone(Hue, .38), A, 1.);
            Matte.Vertex(Vane(B), Up, Tone(Hue, .57), B, 1.);
            Matte.Vertex(Spine(.27 + B * .73), Up, Hue, B, 0.);
            Matte.Quad(K, K + 1, K + 2, K + 3);
        }
    }
    Wire(Matte, Pearl, Side, 1.64, 16, Spine, .12);
    Wire(Metal, Gold, Side, .04, 2, [=](double T){ return Spine(.12 * T); }, 75.);
}
} // namespace CourtGeometry

void FCourtProps::Build(AActor* Owner, UMaterialInterface* VertexMaterial, UMaterialInterface* GoldMaterial,
                        UMaterialInterface* GlowMaterial)
{
    using namespace CourtGeometry;
    if (!Owner || !Owner->GetRootComponent() || TableProps.IsValid()) return;
    {
        FSurface Fabric, Metal;
        BuildCrown(Fabric, Metal);
        Crown = MakeMesh(Owner, FVector::ZeroVector);
        Fabric.Submit(Crown.Get(), 0, VertexMaterial);
        Metal.Submit(Crown.Get(), 1, GoldMaterial);
    }

    FSurface Matte, Metal, Fire;
    FlameShape(Fire);
    auto Candle = [&](FVector Cup, double Length, float Phase, float Intensity, float Radius, bool Key)
    {
        const FVector Tip = CandleCup(Matte, Metal, Cup, Length, Phase);
        UProceduralMeshComponent* Mesh = MakeMesh(Owner, Tip);
        Mesh->SetCastShadow(false);
        Fire.Submit(Mesh, 0, GlowMaterial);
        UPointLightComponent* Light = NewObject<UPointLightComponent>(Owner);
        Light->SetMobility(EComponentMobility::Movable);
        Light->SetupAttachment(Owner->GetRootComponent());
        Light->SetAbsolute(true, true, true);
        Light->SetWorldLocation(Tip + Up * 9.);
        Light->SetCastShadows(Key && bCandleShadows);
        Light->SetVolumetricScatteringIntensity(0.f);
        Light->SetCastRaytracedShadows(ECastRayTracedShadow::Disabled);
        // Bound the near field to keep the wax, wick and brass readable.
        Light->SetUseInverseSquaredFalloff(false);
        Light->SetIntensityUnits(ELightUnits::Unitless);
        Light->SetLightFalloffExponent(2.15f);
        Light->SetIntensity(Intensity);
        Light->SetLightColor(FLinearColor(1.f, .416f, .126f));
        Light->SetAttenuationRadius(Radius);
        Light->SetSourceRadius(6.f);
        Light->SetSoftSourceRadius(8.f);
        Light->SetSpecularScale(.65f);
        Light->RegisterComponent();
        FFlame& Flame = Flames.AddDefaulted_GetRef();
        Flame.Mesh = Mesh;
        Flame.Light = Light;
        Flame.Phase = Phase;
        Flame.Intensity = Intensity;
        Flame.bKeyLight = Key;
    };
    const FVector Foot(345., 229., TableZ);
    const FVector Arm(-15., 59., 0.);
    CandleStand(Metal, Foot, 70.);
    CandleArm(Metal, Foot, -Arm);
    CandleArm(Metal, Foot, Arm);
    Candle(Foot + Up * 70., 45., .7f, 6.1f, 237.f, true);
    Candle(Foot - Arm + Up * 49., 33., 2.6f, 3.2f, 151.f, false);
    Candle(Foot + Arm + Up * 49., 26., 4.6f, 3.f, 145.f, false);

    // The regent's crown occupies (155, 412) at the end of play.
    const FVector Right(257., 347., TableZ);
    const FVector Far(-250., -435., TableZ);
    const FVector Near(-282., -365., TableZ);
    CandleStand(Metal, Right, 47.);
    CandleStand(Metal, Far, 66.);
    CandleStand(Metal, Near, 44.);
    Candle(Right + Up * 47., 39., 5.7f, 5.8f, 202.f, false);
    Candle(Far + Up * 66., 52., 1.1f, 7.3f, 238.f, true);
    Candle(Near + Up * 44., 35., 3.9f, 4.25f, 176.f, false);

    Letter(Matte, Metal, FVector(-184., 446., TableZ));
    Coins(Metal, FVector(62., 389., TableZ), 5);
    Coins(Metal, FVector(35., 416., TableZ), 3);
    Coins(Metal, FVector(63., 450., TableZ), 1);
    Coins(Metal, FVector(-8., 412., TableZ), 1);
    Coins(Metal, FVector(-330., -445., TableZ), 3);
    Coins(Metal, FVector(-311., -494., TableZ), 1);
    TableProps = MakeMesh(Owner, FVector::ZeroVector);
    Matte.Submit(TableProps.Get(), 0, VertexMaterial);
    Metal.Submit(TableProps.Get(), 1, GoldMaterial);
}

void FCourtProps::Tick(float Seconds)
{
    for (const FFlame& Flame : Flames)
    {
        const float T = Seconds + Flame.Phase;
        const float Wind = .42f * FMath::Sin(2.1f * Seconds) + .36f * FMath::Sin(3.9f * T)
                         + .22f * FMath::Sin(6.3f * T);
        const float Pulse = .51f * FMath::Sin(8.7f * T + Wind) + .28f * FMath::Sin(13.2f * T)
                          + .21f * FMath::Sin(19.9f * T);
        if (UProceduralMeshComponent* Mesh = Flame.Mesh.Get())
        {
            Mesh->SetWorldRotation(FRotator(3.f * Wind, 32.f * Wind + 54.f * Flame.Phase, 6.5f * Wind));
            Mesh->SetWorldScale3D(FVector(1. - .12 * Pulse, 1. - .07 * Pulse, 1. + .14 * Pulse - .08 * Wind * Wind));
        }
        if (UPointLightComponent* Light = Flame.Light.Get())
            Light->SetIntensity(Flame.Intensity * (1.f + .072f * Pulse + .029f * Wind));
    }
}

void FCourtProps::SetQuality(int32 Quality)
{
    bCandleShadows = Quality == 2;
    for (const FFlame& Flame : Flames)
        if (Flame.bKeyLight && Flame.Light.IsValid())
            Flame.Light->SetCastShadows(bCandleShadows);
}

void FCourtProps::SetCrown(FVector Location, float Yaw)
{
    if (UProceduralMeshComponent* Mesh = Crown.Get())
        Mesh->SetWorldLocationAndRotation(Location, FRotator(0.f, Yaw, 0.f));
}
