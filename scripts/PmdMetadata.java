import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import net.sourceforge.pmd.lang.rule.RuleSetLoader;
import net.sourceforge.pmd.properties.PropertyDescriptor;

class PmdMetadata {
    static String encode(String value) {
        return Base64.getEncoder().encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }

    static <T> void emit(PropertyDescriptor<T> descriptor, T value) {
        var serializer = descriptor.serializer();
        String type = serializer.isCollection() ? "list" :
            !serializer.enumeratedValues().isEmpty() ? "enum" :
            value instanceof Pattern ? "regex" :
            value instanceof Integer || value instanceof Long ? "integer" :
            value instanceof Number ? "number" : value instanceof Boolean ? "boolean" :
            value instanceof String ? "string" : "unknown";
        String options = serializer.enumeratedValues().stream()
            .map(option -> encode(option.toString())).sorted().collect(Collectors.joining(","));
        String constraints = serializer.getConstraints().stream().map(c -> c.getConstraintDescription())
            .collect(Collectors.joining("\n"));
        String bounds = serializer.getConstraints().stream().flatMap(c -> c.getXmlConstraint().entrySet().stream())
            .map(e -> e.getKey() + "=" + e.getValue()).sorted().collect(Collectors.joining("\n"));
        System.out.println(String.join("\t", "PROP", encode(descriptor.name()), encode(descriptor.description()),
            type, encode(serializer.toString(value)), encode(constraints), encode(bounds), options));
    }

    static <T> void emitRuleProperty(net.sourceforge.pmd.lang.rule.Rule rule, PropertyDescriptor<T> descriptor) {
        emit(descriptor, rule.getProperty(descriptor));
    }

    public static void main(String[] args) {
        var loader = new RuleSetLoader().includeDeprecatedRuleReferences(true).warnDeprecated(false);
        for (String ref : args) {
            String xml = "<ruleset name='Metadata' xmlns='http://pmd.sourceforge.net/ruleset/2.0.0'><description>Metadata</description><rule ref='" + ref + "'/></ruleset>";
            for (var rule : loader.loadFromString("metadata.xml", xml).getRules()) {
                System.out.println(String.join("\t", "RULE", ref,
                    Integer.toString(rule.getPriority().getPriority()), Boolean.toString(rule.isDeprecated())));
                for (var descriptor : rule.getPropertyDescriptors()) {
                    emitRuleProperty(rule, descriptor);
                }
            }
        }
    }
}
