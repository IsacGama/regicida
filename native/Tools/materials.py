"""Import the local artwork and build parameterized surface shaders reproducibly."""
from pathlib import Path
import unreal as ue

path = "/Game/Court"
project = Path(ue.Paths.convert_relative_path_to_full(ue.Paths.project_dir()))
art = project / "assets" / "art"
tiles = project / "Intermediate" / "CourtArt"
lib = ue.EditorAssetLibrary
ed = ue.MaterialEditingLibrary
tools = ue.AssetToolsHelpers.get_asset_tools()

tasks = []
for image in [*sorted(art.glob("*.png")), tiles / "front_tile.png", tiles / "back_tile.png"]:
    task = ue.AssetImportTask()
    task.set_editor_property("automated", True)
    task.set_editor_property("replace_existing", True)
    task.set_editor_property("filename", str(image))
    task.set_editor_property("destination_path", path)
    task.set_editor_property("save", True)
    tasks.append(task)
tools.import_asset_tasks(tasks)
for name in "atlas walnut night avondale bearh drave gantis halvern naghar front_tile back_tile".split():
    assert lib.does_asset_exist(path + "/" + name), name

def surface(name, roughness, metallic, emission, textured=False, shield=False):
    asset = path + "/" + name
    m = lib.load_asset(asset) if lib.does_asset_exist(asset) else tools.create_asset(
        name, path, ue.Material, ue.MaterialFactoryNew())
    ed.delete_all_material_expressions(m)
    m.set_editor_property("two_sided", True)

    def node(cls, x, y, **params):
        n = ed.create_material_expression(m, getattr(ue, "MaterialExpression" + cls), x, y)
        for key, value in params.items():
            n.set_editor_property(key, value)
        return n

    def link(a, b, pin, output=""):
        assert ed.connect_material_expressions(a, output, b, pin), (name, pin)

    def result(source, prop):
        assert ed.connect_material_property(source, "", getattr(ue.MaterialProperty, "MP_" + prop)), prop

    base = node("VertexColor", -1100, -100)
    if textured:
        tex = node("TextureSampleParameter2D", -1100, 150, parameter_name="Artwork",
                   texture=lib.load_asset(path + ("/drave" if shield else "/walnut")))
        if shield:
            # Only the transparent crest is inset. The map fills the surface.
            scale = 1 / 0.85
            uv = node("TextureCoordinate", -1840, 150, u_tiling=scale, v_tiling=scale)
            center = node("Add", -1610, 150, const_b=(1 - scale) / 2)
            clamp = node("Saturate", -1380, 150)
            link(uv, center, "A")
            link(center, clamp, "")
            link(clamp, tex, "UVs")
            paper = node("TextureSampleParameter2D", -1420, -520, parameter_name="Parchment",
                         texture=lib.load_asset(path + "/front_tile"))
            contrast = node("ScalarParameter", -1420, -190, parameter_name="InkContrast", default_value=1.0)
            ink = node("Power", -1080, -380)
            link(paper, ink, "Base", "RGB")
            link(contrast, ink, "Exp")
            mix = node("LinearInterpolate", -690, 0)
            link(ink, mix, "A")
            link(tex, mix, "B", "RGB")
            link(tex, mix, "Alpha", "A")
        else:
            mix = node("Multiply", -690, 0)
            link(tex, mix, "A", "RGB")
            link(base, mix, "B")
        base = mix
    result(base, "BASE_COLOR")
    emit = node("Multiply", -320, 220, const_b=emission)
    link(base, emit, "A")
    result(emit, "EMISSIVE_COLOR")
    result(node("Constant", -340, 440, r=roughness), "ROUGHNESS")
    result(node("Constant", -340, 560, r=metallic), "METALLIC")
    ed.recompile_material(m)
    assert lib.save_loaded_asset(m, False)

surface("M_Oak", 0.49, 0.04, 0.11, True)
surface("M_Paper", 0.77, 0, 0.15, True)
surface("M_Enamel", 0.60, 0.02, 0.13, True, True)
surface("M_Vertex", 0.55, 0.05, 0.13)
surface("M_Gold", 0.32, 0.63, 0.18)
surface("M_Glow", 0.65, 0, 4.0)
ue.log("REGICIDA_MATERIALS_READY")
